/*
 * OS-540 · convite e confirmação de presença (Rio Bossa Nossa, etapa 1).
 *
 * Os tipos e a chamada da edge `convite`, como está no contrato
 * (`_docs/os540-rio-bossa-nossa/contrato-edge.md`, na raiz do workspace). A página
 * `/convite/:token` é pública e sem conta: quem identifica o convidado é o token
 * do link, e mais nada. Por isso a chamada é um `fetch` cru com a chave pública
 * (a edge é `verify_jwt = false`), nunca o cliente logado do site: se o navegador
 * já tiver uma conta aberta, ela não entra nesta conversa.
 *
 * Regra do contrato: erro de regra vem com HTTP 200 e `ok: false`; limite de
 * tentativas vem com 429 e `code: "limite"`. Aqui tudo vira o mesmo formato
 * (`{ ok: false, code }`), e esta função nunca lança.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

const URL_SUPABASE = import.meta.env.VITE_SUPABASE_URL as string;
const CHAVE_PUBLICA = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

export type SituacaoDoConvidado = 'convidado' | 'confirmado' | 'nao_vai' | 'cancelado';

export interface CampanhaDoConvite {
  nome: string;
  arte_url?: string | null;
  logo_url?: string | null;
  cor_primaria?: string | null;
  cor_fundo?: string | null;
  /** A cor de apoio do festival (a areia do Rio Bossa Nossa): enfeite, nunca letra pequena. */
  cor_apoio?: string | null;
  patrocinador?: string | null;
  local?: string | null;
  /** As datas, já escritas pelo servidor ("22, 23 e 24 de janeiro de 2027"). */
  quando?: string | null;
}

export interface ListaDoConvite {
  tipo: string;
  marca_dias: boolean;
  acompanhantes: number;
}

export interface ConvidadoDoConvite {
  nome: string;
  email: string;
  celular: string;
  situacao: SituacaoDoConvidado;
}

export interface EventoDoConvite {
  id: string;
  titulo: string;
  /** 'aaaa-mm-dd' */
  data: string;
  /** 'hh:mm' */
  hora?: string | null;
  local?: string | null;
}

export interface IngressoDoConvite {
  evento_id: string;
  titulo: string;
  data: string;
  codigo: string;
}

export interface AceiteFacialDoConvite {
  versao: string;
  texto: string;
  /** O endereço da Política de Privacidade, para o link que fica junto do aceite. */
  politica_url?: string | null;
}

export interface InfoDoConvite {
  ok: true;
  campanha: CampanhaDoConvite;
  lista: ListaDoConvite;
  convidado: ConvidadoDoConvite;
  eventos: EventoDoConvite[];
  facial: { cadastrada: boolean };
  aceite_facial: AceiteFacialDoConvite;
  ingressos: IngressoDoConvite[];
  /** Só quando `convidado.situacao` é 'confirmado': o código de entrada do convidado. */
  codigo_entrada?: string | null;
  /** Só quando confirmado: o texto que vai DENTRO do QR Code (o mesmo do e-mail). */
  qr?: string | null;
  /**
   * Só quando confirmado: o e-mail do ingresso saiu? `false` = falhou (a tela diz para
   * guardar o link); ausente = o servidor não sabe (a tela não promete e-mail nenhum).
   */
  email_ingresso_enviado?: boolean | null;
}

/**
 * O convidado tem ingresso vivo? `situacao: 'cancelado'` (confirmou e ficou sem
 * ingresso) e "confirmado" sem ingresso nenhum dão no mesmo: a tela mostra "Presença
 * cancelada", nunca "Presença confirmada" nem QR Code.
 */
export const semIngressoVivo = (r: Pick<InfoDoConvite, 'convidado' | 'ingressos'>): boolean =>
  r.convidado.situacao === 'cancelado' || (r.convidado.situacao === 'confirmado' && (r.ingressos ?? []).length === 0);

export interface ConfirmacaoDoConvite {
  ok: true;
  situacao: 'confirmado';
  codigo_entrada: string;
  /** O texto que vai dentro do QR Code. Sem ele, vale o `codigo_entrada`. */
  qr?: string | null;
  email_enviado: boolean;
  ingressos: IngressoDoConvite[];
}

export interface FacialDoConvite {
  ok: true;
  facial: { cadastrada: boolean };
}

export interface RecusaDoConvite {
  ok: true;
  situacao: 'nao_vai';
}

export type CodigoDeErroDoConvite =
  | 'link_invalido'
  | 'convite_encerrado'
  | 'esgotado'
  | 'dados_invalidos'
  | 'sem_dia'
  | 'nao_confirmado'
  | 'ja_confirmado'
  | 'facial_invalida'
  | 'limite'
  | 'erro';

export type CampoDoConvite = 'nome' | 'email' | 'celular';

/** Por que o servidor recusou a foto (`facial_invalida`). */
export type MotivoDaFacial = 'sem_aceite' | 'versao_do_aceite' | 'formato' | 'tamanho';

export interface ErroDoConvite {
  ok: false;
  code: CodigoDeErroDoConvite;
  /** Em `dados_invalidos`: qual campo o servidor recusou. */
  campo?: CampoDoConvite | null;
  /**
   * Em `facial_invalida`: um `MotivoDaFacial`. Em `dados_invalidos` no e-mail:
   * 'email_ja_confirmado' (aquele e-mail já tem presença confirmada naquele dia).
   */
  motivo?: string | null;
  /** Em `convite_encerrado`: a campanha, para a tela manter a cara do festival. */
  campanha?: CampanhaDoConvite | null;
  /** Em `facial_invalida` por `versao_do_aceite`: o texto novo, para a pessoa ler de novo. */
  aceite_facial?: AceiteFacialDoConvite | null;
}

export interface DadosDaConfirmacao {
  nome: string;
  email: string;
  /** Só os números, com o DDD. */
  celular: string;
  lembrete_whatsapp: boolean;
  /** Os `evento.id` marcados. Só vai quando a lista pede o dia (`lista.marca_dias`). */
  dias?: string[];
}

/** O que a tela diz em cada erro. Texto do contrato, aprovado junto com a página. */
export const MENSAGEM_DO_ERRO: Record<CodigoDeErroDoConvite, string> = {
  link_invalido: 'Este link não é válido. Fale com quem enviou o seu convite.',
  convite_encerrado: 'As confirmações deste convite estão encerradas.',
  esgotado: 'As vagas deste convite acabaram.',
  dados_invalidos: 'Confira os seus dados e tente de novo.',
  sem_dia: 'Marque pelo menos um dia.',
  nao_confirmado: 'Confirme a sua presença antes de cadastrar a facial.',
  ja_confirmado: 'A sua presença já está confirmada.',
  facial_invalida: 'Não deu para usar essa foto. Tire outra, de frente e em um lugar claro.',
  limite: 'Muitas tentativas. Espere um minuto e tente de novo.',
  erro: 'Não deu certo agora. Tente de novo em instantes.',
};

/** O que a câmera diz quando o servidor recusa a foto, por motivo. */
export const MENSAGEM_DA_FACIAL: Record<MotivoDaFacial, string> = {
  sem_aceite: 'Marque a autorização antes de tirar a foto.',
  versao_do_aceite: 'O texto da autorização mudou. Leia de novo e tire outra foto.',
  formato: 'Não deu para usar essa foto. Tire outra.',
  tamanho: 'A foto ficou grande demais. Tire outra.',
};

/** Recado do campo de e-mail quando aquele e-mail já confirmou presença naquele dia. */
export const MENSAGEM_EMAIL_JA_CONFIRMADO =
  'Este e-mail já tem presença confirmada neste dia. Use outro e-mail ou procure o ingresso na sua caixa de entrada.';

const CODIGOS = Object.keys(MENSAGEM_DO_ERRO) as CodigoDeErroDoConvite[];

async function chamar<T extends { ok: true }>(corpo: Record<string, unknown>): Promise<T | ErroDoConvite> {
  try {
    const resposta = await fetch(`${URL_SUPABASE}/functions/v1/convite`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: CHAVE_PUBLICA,
        Authorization: `Bearer ${CHAVE_PUBLICA}`,
      },
      body: JSON.stringify(corpo),
    });
    const json = (await resposta.json().catch(() => null)) as Record<string, unknown> | null;
    if (json && json.ok === true && resposta.ok) return json as unknown as T;
    const recusa = (json ?? {}) as Partial<ErroDoConvite>;
    return {
      ok: false,
      code: recusa.code && CODIGOS.includes(recusa.code) ? recusa.code : resposta.status === 429 ? 'limite' : 'erro',
      campo: recusa.campo ?? null,
      motivo: recusa.motivo ?? null,
      campanha: recusa.campanha ?? null,
      aceite_facial: recusa.aceite_facial ?? null,
    };
  } catch {
    // sem rede, resposta cortada: para o convidado é "tente de novo"
    return { ok: false, code: 'erro' };
  }
}

/** Ao abrir a página. O servidor grava o toque no link. */
export const conviteInfo = (token: string) => chamar<InfoDoConvite>({ acao: 'info', token });

/** Confirmar presença. Chamar de novo devolve o mesmo resultado, sem outro ingresso. */
export const conviteConfirmar = (token: string, dados: DadosDaConfirmacao) =>
  chamar<ConfirmacaoDoConvite>({ acao: 'confirmar', token, ...dados });

/**
 * A facial do convidado. Só depois de confirmar, e só com o aceite: o servidor
 * recusa e não guarda nada sem `aceite: true` e a versão do texto que a pessoa leu.
 * `foto` é um JPEG em data URL.
 */
export const conviteFacial = (token: string, versaoDoAceite: string, foto: string) =>
  chamar<FacialDoConvite>({ acao: 'facial', token, aceite: true, versao_aceite: versaoDoAceite, foto });

/** "Não vou poder ir". Só para quem ainda não confirmou. */
export const conviteRecusar = (token: string) => chamar<RecusaDoConvite>({ acao: 'recusar', token });

/*
 * O envio da câmera do site (`FacialCaptureFullscreen`) não foi tocado (dela, o convite
 * só usa a propriedade `tema`, de aparência). Ela manda a foto por
 * `cliente.functions.invoke('facial-enroll', { body: { photo_base64, ... } })` e lê
 * `{ data: { success, error } }` de volta; a propriedade `cliente` dela existe para
 * trocar quem envia (a página do celular já usa). Aqui o "cliente" é um objeto que
 * só sabe fazer essa chamada, e em vez de gravar na conta de alguém ele entrega a
 * foto para quem chamou (a página do convite, que manda para a edge `convite` com o
 * token e o aceite). Nada vai para a `facial-enroll`.
 *
 * ⚠️ Se a câmera passar a usar outra coisa do cliente (`auth`, outra função), este
 * adaptador precisa acompanhar: é o único ponto que depende do miolo dela.
 */
export function clienteDaCameraDoConvite(
  enviar: (fotoEmDataUrl: string) => Promise<{ ok: true } | { ok: false; mensagem: string }>,
): SupabaseClient {
  const adaptador = {
    functions: {
      invoke: async (_funcao: string, opcoes?: { body?: { photo_base64?: string } }) => {
        const base64 = opcoes?.body?.photo_base64;
        if (!base64) return { data: { success: false, error: MENSAGEM_DO_ERRO.facial_invalida }, error: null };
        const resultado = await enviar(`data:image/jpeg;base64,${base64}`);
        return resultado.ok === true
          ? { data: { success: true }, error: null }
          : { data: { success: false, error: resultado.mensagem }, error: null };
      },
    },
  };
  return adaptador as unknown as SupabaseClient;
}

// ---------------------------------------------------------------------------
// Datas e celular, do jeito que o convidado lê
// ---------------------------------------------------------------------------

const DIAS_DA_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** 'aaaa-mm-dd' em partes, sem passar por fuso (a data do evento é a do lugar). */
export function partesDaData(data: string) {
  const [ano, mes, dia] = (data || '').slice(0, 10).split('-').map(Number);
  if (!ano || !mes || !dia) return null;
  const semana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay();
  return {
    ano,
    dia,
    mes: MESES[mes - 1],
    mesCurto: MESES[mes - 1].slice(0, 3),
    semana: DIAS_DA_SEMANA[semana],
    semanaCurta: DIAS_DA_SEMANA[semana].slice(0, 3),
  };
}

/** "Sexta, 22 de janeiro" */
export function dataPorExtenso(data: string): string {
  const p = partesDaData(data);
  return p ? `${p.semana}, ${p.dia} de ${p.mes}` : '';
}

/** '08:00' vira "8h"; '19:30' vira "19h30". */
export function horaCurta(hora?: string | null): string {
  if (!hora) return '';
  const [h, m] = hora.split(':').map(Number);
  if (h === undefined || Number.isNaN(h)) return '';
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

/**
 * O período do festival numa linha: "22, 23 e 24 de janeiro de 2027". Dias de meses
 * diferentes saem um a um ("31 de janeiro e 1 de fevereiro de 2027").
 */
export function resumoDasDatas(datas: string[]): string {
  const unicas = Array.from(new Set(datas.map((d) => (d || '').slice(0, 10)))).sort();
  const partes = unicas.map(partesDaData).filter(Boolean) as NonNullable<ReturnType<typeof partesDaData>>[];
  if (partes.length === 0) return '';
  const juntar = (itens: string[]) =>
    itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
  const ultimo = partes[partes.length - 1];
  const mesmoMes = partes.every((p) => p.mes === ultimo.mes && p.ano === ultimo.ano);
  if (mesmoMes) return `${juntar(partes.map((p) => String(p.dia)))} de ${ultimo.mes} de ${ultimo.ano}`;
  return `${juntar(partes.map((p) => `${p.dia} de ${p.mes}`))} de ${ultimo.ano}`;
}

/** Só os números do celular (com DDD), sem o 55 da frente quando ele veio junto. */
export function numerosDoCelular(valor: string): string {
  const numeros = (valor || '').replace(/\D/g, '');
  return numeros.length > 11 && numeros.startsWith('55') ? numeros.slice(2) : numeros.slice(0, 11);
}

/** "(21) 99999-0000" enquanto a pessoa digita. */
export function celularFormatado(valor: string): string {
  const n = numerosDoCelular(valor);
  if (n.length <= 2) return n.length ? `(${n}` : '';
  if (n.length <= 6) return `(${n.slice(0, 2)}) ${n.slice(2)}`;
  if (n.length <= 10) return `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
}

function canaisDoHex(hex: string | null | undefined): [number, number, number] | null {
  const limpo = (hex || '').trim().replace('#', '');
  const cheio = limpo.length === 3 ? limpo.split('').map((c) => c + c).join('') : limpo;
  if (!/^[0-9a-fA-F]{6}$/.test(cheio)) return null;
  return [0, 2, 4].map((i) => parseInt(cheio.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** A cor é válida e escura o bastante para letra branca por cima? */
export function corEscura(hex: string | null | undefined): boolean {
  const canais = canaisDoHex(hex);
  if (!canais) return false;
  const [r, g, b] = canais.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18;
}

/** A cor veio num formato que dá para usar ('#RGB' ou '#RRGGBB')? */
export const corValida = (hex: string | null | undefined): hex is string => canaisDoHex(hex) !== null;

/** '#E8C235' vira '49 80% 56%', o formato que as variáveis de cor do site pedem. */
export function hexParaHsl(hex: string | null | undefined, reserva: string): string {
  const canais = canaisDoHex(hex);
  if (!canais) return reserva;
  const [r, g, b] = canais;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}
