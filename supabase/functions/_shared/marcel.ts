// Cliente da API de pagamentos da FestPag (Marcel). Um lugar só para falar com
// ela, porque as armadilhas dela são sutis e repeti-las em cada edge é receita
// de erro caro — cobrança dupla, venda liberada sem pagamento.
//
// Documentação: API-PAGAMENTOS-INTEGRACAO.md (recebida em 17/08/2026).
//
// AS TRÊS REGRAS QUE A PRÓPRIA DOC DESTACA, E QUE ESTE ARQUIVO IMPÕE:
//   1. `aprovado:true` no /pix NÃO é pagamento — é "cobrança criada". Quem
//      liberar a venda ali entrega ingresso sem receber. Só /checkpix com
//      status "3" aprova.
//   2. Recusa chega com HTTP 200. Decidir SEMPRE pelo campo `aprovado`, nunca
//      pelo código HTTP.
//   3. Timeout e erro 500 NÃO significam recusa — a cobrança pode ter passado.
//      Refazer às cegas cobra o cliente duas vezes. Consultar antes.

const BASE_PADRAO = 'https://southamerica-east1-festpag-bea41.cloudfunctions.net/app';

export type StatusMarcel = '1' | '3' | '5' | '6' | '7';

/** Só "3" é pago. Qualquer outra coisa NÃO libera venda. */
export const PAGO = '3';

export interface RespostaPix {
  aprovado: boolean;
  transactionId?: number | string;
  transacaoId?: string;
  pixCode?: string;
  error?: string;
  message?: string;
  /** Código HTTP da resposta: entra no motivo quando o Pix não nasce (OS-551). */
  http?: number;
}

export interface RespostaCredito {
  aprovado: boolean;
  transactionId?: number | string;
  transacaoId?: string;
  parcelas?: number;
  message?: string;
  authorizationCode?: string | null;
  error?: string;
  maxParcelas?: number;
  opcoes?: unknown;
  /** Código HTTP da resposta: entra no motivo da recusa que vier com erro 5xx (OS-551). */
  http?: number;
}

export interface RespostaConsulta {
  aprovado: boolean;
  status?: StatusMarcel | string;
  message?: string;
  error?: string;
}

export class MarcelIndisponivel extends Error {
  /** Número da transação, quando a cobrança ficou em dúvida e a resposta trouxe um: é por ele
   *  que a casa acha a compra na Safe2Pay. */
  transactionId?: string;
  constructor(msg: string, transactionId?: number | string) {
    super(msg);
    this.name = 'MarcelIndisponivel';
    if (transactionId) this.transactionId = String(transactionId);
  }
}

function config() {
  const base = Deno.env.get('MARCEL_PIX_BASE') || BASE_PADRAO;
  const apiKey = Deno.env.get('MARCEL_API_KEY');
  // A chave autoriza cobrança: é segredo de servidor e nunca vai para o cliente.
  // Sem ela a API responde 401 em TODAS as rotas — falhar aqui, claro, é melhor
  // que descobrir no meio de um checkout.
  if (!apiKey) throw new MarcelIndisponivel('MARCEL_API_KEY não configurada');
  return { base: base.replace(/\/+$/, ''), apiKey };
}

interface Chamada { method: 'GET' | 'POST' | 'DELETE'; body?: unknown; timeoutMs?: number }

async function chamar<T>(caminho: string, init: Chamada): Promise<T> {
  return (await chamarComHttp<T>(caminho, init)).corpo;
}

/** O mesmo que `chamar`, com o código HTTP ao lado: só a cobrança precisa dele. */
async function chamarComHttp<T>(caminho: string, init: Chamada): Promise<{ http: number; corpo: T }> {
  const { base, apiKey } = config();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 20_000);
  try {
    const resp = await fetch(`${base}${caminho}`, {
      method: init.method,
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
    // Devolve o corpo mesmo em não-2xx: a API usa 200 para recusa e 400 para
    // regra de negócio (parcelas acima do máximo), e os dois trazem dado útil.
    const texto = await resp.text();
    try {
      return { http: resp.status, corpo: JSON.parse(texto) as T };
    } catch {
      throw new MarcelIndisponivel(`resposta ilegível (HTTP ${resp.status})`);
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Opções de parcelamento aceitas para um valor. NUNCA calcular isso na tela:
 *  a API recusa a venda inteira se a parcela ficar abaixo de R$5. */
export function parcelasAceitas(amount: number) {
  return chamar<{ ok: boolean; maxParcelas: number; minimoPorParcela: number; opcoes: unknown[] }>(
    `/parcelas?amount=${encodeURIComponent(amount.toFixed(2))}`,
    { method: 'GET' },
  );
}

/** Cria a cobrança PIX. ⚠️ `aprovado:true` aqui é só "cobrança criada". */
export async function criarPix(input: {
  amount: number;
  description?: string;
  purchaseId: string;
  customer: { name?: string; cpf: string; email?: string; phone?: string };
}): Promise<RespostaPix> {
  const { http, corpo } = await chamarComHttp<RespostaPix>('/pix', {
    method: 'POST',
    body: {
      // Reais com centavos decimais (52.50), NUNCA em centavos.
      amount: Number(input.amount.toFixed(2)),
      description: input.description,
      // purchaseId é o que permite reconciliar depois. Mandar SEMPRE.
      purchaseId: input.purchaseId,
      customer: input.customer,
    },
  });
  return { ...corpo, http };
}

/** Consulta se o PIX foi pago. É a ÚNICA coisa que autoriza liberar a venda. */
export function consultarPix(transactionId: string | number) {
  return chamar<RespostaConsulta>('/checkpix', {
    method: 'POST',
    body: { transactionId: String(transactionId) },
  });
}

/** Para comparar frases do provedor: sem acento, caixa, espaço dobrado nem ponto final. */
function semEnfeite(v: unknown): string {
  return String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\s+/g, ' ').trim().replace(/\.$/, '');
}

// As recusas de cartão que valem mesmo se chegarem com erro 5xx, FRASE INTEIRA: 181 das 187
// gravadas em `orders.mp_status_detail` até 23/12/2026. O código HTTP delas nunca foi guardado,
// então não dá para afirmar que recusa de verdade não chega com 5xx. Por isso a lista: 85 das
// 181 vieram sem número de transação, e tratá-las como dúvida prenderia a vaga e mandaria "não
// tente de novo" a quem só precisa trocar de cartão. ⚠️ Fica o risco que já existia: se uma
// delas vier com 5xx de uma cobrança que passou, o cliente paga duas vezes. Só o Marcel sabe.
//
// FORA, de propósito: "Transação cancelada" (as outras 6). Veio com número de transação todas as
// vezes, então com 5xx fica em dúvida e a casa confere por ele. Com HTTP 200 e `aprovado: false`
// segue sendo recusa, como qualquer frase.
const FRASES_DE_RECUSA = new Set([
  'Pagamento recusado',
  'O número do cartão informado é inválido. Verifique o número digitado e tente novamente.',
  'O nome do titular do cartão pode possuir no máximo 25 caracteres.',
  'O cartão informado ja está vencido.',
  'A data de validade do cartão deve possuir exatamente 7 digitos e obedecer o formado MM/yyyy.',
].map(semEnfeite));

/**
 * A resposta da cobrança deixa dúvida se cobrou? (OS-551)
 *
 * A tabela de erros da API diz que 500 é "falha de comunicação, NÃO repita às cegas": a
 * cobrança pode ter passado. Antes, esse 500 virava "Pagamento recusado. Tente outro cartão":
 * o pedido morria, o ingresso voltava para a venda e o cliente pagava de novo.
 *
 * Com erro 5xx nada na resposta prova a recusa sozinho: nem `aprovado: false` (vem junto com
 * "timeout"), nem número de transação, nem uma palavra solta ("invalid json", "Resposta
 * inválida da Safe2Pay", "erro ao gravar parcelas"). Só é recusa a frase inteira conhecida, em
 * tudo o que veio escrito, ou a chave que não pôde ser conferida ("nada foi cobrado").
 */
function cobrancaEmDuvida(http: number, c: RespostaCredito | null): boolean {
  if (c?.aprovado === true) return false;
  // 4xx: a API barrou antes do banco (dado do cartão, parcela, chave). 408 é prazo esgotado.
  if (http >= 400 && http < 500 && http !== 408) return false;
  // A recusa normal: HTTP 200 com `aprovado: false`.
  if (http < 400 && c?.aprovado === false) return false;
  if (c?.error === 'auth_indisponivel') return false;
  const escrito = [c?.error, c?.message].filter(Boolean);
  return escrito.length === 0 || !escrito.every((t) => FRASES_DE_RECUSA.has(semEnfeite(t)));
}

/**
 * Cobra no crédito. `aprovado:false` com HTTP 200 é recusa do banco. Lança
 * `MarcelIndisponivel` quando não dá para saber se cobrou: quem chama deixa o pedido
 * PENDENTE e não solta nada.
 */
export async function cobrarCredito(input: {
  amount: number;
  parcelas: number;
  description?: string;
  purchaseId: string;
  card?: { holder: string; number: string; expiration: string; cvv: string };
  cartaoId?: string;
  customer: { name?: string; cpf: string; email?: string };
}): Promise<RespostaCredito> {
  const { http, corpo } = await chamarComHttp<RespostaCredito>('/credit', {
    method: 'POST',
    body: {
      amount: Number(input.amount.toFixed(2)),
      parcelas: input.parcelas,
      description: input.description,
      purchaseId: input.purchaseId,
      ...(input.cartaoId ? { cartaoId: input.cartaoId } : { card: input.card }),
      customer: input.customer,
    },
    // Cartão demora mais que PIX: o banco entra no caminho.
    timeoutMs: 40_000,
  });
  if (cobrancaEmDuvida(http, corpo)) {
    const texto = [corpo?.error, corpo?.message].filter(Boolean)
      .map((t) => (typeof t === 'string' ? t : JSON.stringify(t))).join(' · ');
    throw new MarcelIndisponivel(`HTTP ${http}${texto ? ` · ${texto}` : ''}`, corpo?.transactionId);
  }
  return { ...corpo, http };
}

/** Reconfere uma venda que ficou em dúvida (queda de rede no meio da compra).
 *  Exige que o purchaseId tenha ido na cobrança original.
 *  ⚠️ No mundo real ela NÃO devolve o `status` da doc para compra no cartão (423 pedidos
 *  perguntados até 23/12/2026, nenhum com `status`): quem pergunta de cartão lê a resposta
 *  por `lerConsultaDoCartao` (`dinheiroAprovado.ts`). */
export function reconciliar(purchaseId: string, timeoutMs?: number) {
  return chamar<RespostaConsulta>('/reconcile', {
    method: 'POST',
    body: { purchaseId },
    timeoutMs,
  });
}

/**
 * Telefone no formato que a API aceita: DDD + número, SEM código de país.
 *
 * ⚠️ Descoberto em produção (18/08/2026), na primeira tentativa real de compra:
 * telefone com 13 dígitos (`5548999171313`) faz a API RECUSAR a cobrança, e o
 * cliente vê "erro na edge function" sem explicação. Com 11 (`48999171313`)
 * passa. A documentação mostra o exemplo sem o país — e muito cadastro do site
 * guarda o telefone COM o 55, então isso derrubaria parte das vendas.
 *
 * Devolve `undefined` quando não sobra um telefone plausível: o campo é
 * opcional na API, e mandar lixo é pior do que não mandar.
 */
export function telefoneParaMarcel(bruto: string | null | undefined): string | undefined {
  const d = String(bruto ?? '').replace(/\D/g, '');
  if (!d) return undefined;
  // 55 + DDD + 8 ou 9 dígitos → tira o país.
  const semPais = (d.length === 12 || d.length === 13) && d.startsWith('55') ? d.slice(2) : d;
  // Sobrou algo com cara de DDD + número? Senão, melhor omitir.
  return (semPais.length === 10 || semPais.length === 11) ? semPais : undefined;
}
