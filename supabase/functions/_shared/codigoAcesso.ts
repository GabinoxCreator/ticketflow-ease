/*
 * O motor do código de acesso: gera, guarda (só o hash), entrega pelo canal e
 * confere. Serve ao cadastro, ao login (senha + código), à confirmação de um
 * canal novo e à recuperação de senha. Plano de 09/09/2026 — `_docs/plano-login-cpf-whatsapp.md`.
 * Desde 07/10/2026 serve também ao PIN esquecido do produtor (OS-166).
 *
 * Regras que não se negociam:
 *   · O código nunca é gravado nem logado — só `sha256(id:código)`.
 *   · Vale 10 minutos. Cinco erros queimam o desafio (é preciso pedir outro), e um endereço de
 *     internet que erra demais, somando todos os códigos, espera (`conferir_codigo_de_acesso`).
 *   · Pedir código tem limite por destino (3 em 15 min) e por IP (`REDE`, folgado),
 *     fail-closed pelo `check_rate_limit` que o checkout já usa.
 *   · Um pedido novo para o mesmo destino/propósito apaga os anteriores em aberto.
 *   · Quem chama é sempre uma edge com service role (`auth_codigos` não tem
 *     política: pela API pública ninguém lê nem escreve).
 */
import { checkRateLimit, rateLimitResponse, type RateLimitResult } from './rateLimit.ts';
import { enviarCodigoWhatsApp, mascararNumero } from './whatsapp.ts';
import { assuntoCodigo, htmlCodigo } from './emailCodigo.ts';
import { generateOtpCode } from './otp.ts';
import { maskEmail } from './pii.ts';

export const VALIDADE_MIN = 10;
/*
 * Depois de a pessoa provar o canal, o cadastro ainda pede senha (e oferece a
 * facial). Se o prazo continuasse valendo os 10 minutos do envio, dava para
 * confirmar o WhatsApp no minuto 9 e perder a conta no minuto 11, escolhendo
 * senha. A prova reabre o relógio.
 */
export const JANELA_PROVA_MIN = 15;

/*
 * Teto por endereço de internet, em 10 minutos (OS-554, 24/12/2026). O Wi-Fi do evento e a
 * operadora de celular põem a fila inteira atrás do mesmo endereço: com 10 códigos em 15 min,
 * a 11ª pessoa da fila ficava 30 min sem conseguir criar conta. Os mesmos números do link de
 * cortesia (OS-313): `sensivel` para o que manda código, confere senha ou procura conta;
 * `geral` para a porta da edge. A trava apertada continua por e-mail (3 em 15 min) e por
 * conta (5 senhas em 15 min).
 * ⚠️ Mudou aqui: redeploy de `auth-codigo`, `auth-identificar`, `auth-canal` e `pin-recuperar`
 * juntas. O contador `codigo:ip` é um só para todas: a que ficar na versão velha bloqueia as outras.
 */
export const REDE = { sensivel: 40, geral: 400, janelaS: 600, bloqueioS: 300 } as const;

export type Proposito = 'cadastro' | 'login' | 'canal' | 'reset' | 'pin';
export type Canal = 'whatsapp' | 'email';

export type PedidoDeCodigo = {
  proposito: Proposito;
  canal: Canal;
  /** "55DDDNÚMERO" ou e-mail em minúsculas — já normalizado por quem chama. */
  destino: string;
  cpf?: string | null;
  userId?: string | null;
  nome?: string | null;
  ip: string;
  /* E-mail com texto próprio (o PIN esquecido não é "código para entrar").
   * Sem isto, sai o e-mail padrão do código de acesso. */
  emailPersonalizado?: (codigo: string) => { assunto: string; html: string };
};

export type ResultadoEnvio =
  | { ok: true; desafioId: string; expiraEm: string }
  | { ok: false; erro: 'rate_limited' | 'rate_limit_unavailable'; rateLimit: RateLimitResult }
  | { ok: false; erro: 'whatsapp_indisponivel' | 'whatsapp_recusou' | 'whatsapp_nao_configurado' | 'email_nao_enviado' | 'resend_nao_configurado' | 'falha_ao_guardar' };

export type Desafio = {
  id: string;
  proposito: Proposito;
  canal: Canal;
  destino: string;
  cpf: string | null;
  user_id: string | null;
  /* Nome do titular vindo do registro pelo CPF (só no cadastro). Espera aqui
   * entre o pedido do código e a criação da conta — o navegador não participa. */
  nome: string | null;
};

export type CodigoRecusado = {
  ok: false;
  erro: 'nao_encontrado' | 'expirado' | 'queimado' | 'codigo_invalido' | 'nao_provado' | 'rate_limited' | 'rate_limit_unavailable';
  tentativasRestantes?: number;
  /** Só quando o endereço errou demais, ou o banco não respondeu. */
  rateLimit?: RateLimitResult;
};
export type ResultadoConferencia = { ok: true; desafio: Desafio } | CodigoRecusado;

async function sha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function textoWhatsApp(codigo: string): string {
  // Uma linha só (Gabriel, 10/10/2026): mensagem curta parece menos robô
  // depois da restrição por spam de 07/10.
  return `Seu código FestPag: *${codigo}*. Vale por ${VALIDADE_MIN} minutos, não passe para ninguém.`;
}

async function entregar(
  canal: Canal, destino: string, codigo: string, nome: string | null | undefined,
  emailPersonalizado?: PedidoDeCodigo['emailPersonalizado'],
): Promise<ResultadoEnvio | null> {
  if (canal === 'whatsapp') {
    // API oficial quando configurada (OS-174); senão, o texto pela Evolution.
    const r = await enviarCodigoWhatsApp(destino, codigo, textoWhatsApp(codigo), { timeoutMs: 8_000 });
    if (r.ok) return null;
    return { ok: false, erro: r.erro as 'whatsapp_indisponivel' | 'whatsapp_recusou' | 'whatsapp_nao_configurado' };
  }
  const chave = Deno.env.get('RESEND_API_KEY');
  if (!chave) return { ok: false, erro: 'resend_nao_configurado' };
  const Resend = (await import('https://esm.sh/resend@2.0.0')).Resend;
  const resend = new Resend(chave);
  const proprio = emailPersonalizado ? emailPersonalizado(codigo) : null;
  const { error } = await resend.emails.send({
    from: 'FestPag <naoresponda@festpag.com.br>',
    to: [destino],
    subject: proprio ? proprio.assunto : assuntoCodigo(codigo),
    html: proprio ? proprio.html : htmlCodigo({ codigo, nome, validadeMin: VALIDADE_MIN }),
  });
  if (error) {
    console.error('[CODIGO] Resend recusou para', maskEmail(destino), error);
    return { ok: false, erro: 'email_nao_enviado' };
  }
  return null;
}

/** Gera, guarda e entrega. Devolve o id do desafio, que a tela devolve junto do código. */
export async function criarEEnviarCodigo(admin: any, pedido: PedidoDeCodigo): Promise<ResultadoEnvio> {
  const destino = pedido.canal === 'email' ? pedido.destino.trim().toLowerCase() : pedido.destino;

  const rlDestino = await checkRateLimit(admin, `codigo:${pedido.canal}:${destino}`, 3, 900, 1800);
  if (!rlDestino.allowed) return { ok: false, erro: rlDestino.unavailable ? 'rate_limit_unavailable' : 'rate_limited', rateLimit: rlDestino };
  const rlIp = await checkRateLimit(admin, `codigo:ip:${pedido.ip}`, REDE.sensivel, REDE.janelaS, REDE.bloqueioS);
  if (!rlIp.allowed) return { ok: false, erro: rlIp.unavailable ? 'rate_limit_unavailable' : 'rate_limited', rateLimit: rlIp };

  // Um pedido novo invalida os anteriores em aberto para o mesmo destino/propósito.
  await admin.from('auth_codigos')
    .update({ usado_em: new Date().toISOString() })
    .eq('destino', destino).eq('proposito', pedido.proposito).is('usado_em', null);

  const id = crypto.randomUUID();
  const codigo = generateOtpCode();
  const expiraEm = new Date(Date.now() + VALIDADE_MIN * 60 * 1000).toISOString();

  const { error } = await admin.from('auth_codigos').insert({
    id,
    proposito: pedido.proposito,
    canal: pedido.canal,
    destino,
    cpf: pedido.cpf ?? null,
    user_id: pedido.userId ?? null,
    nome: pedido.nome ?? null,
    codigo_hash: await sha256Hex(`${id}:${codigo}`),
    expira_em: expiraEm,
    ip: pedido.ip,
  });
  if (error) {
    console.error('[CODIGO] não guardou', error.message);
    return { ok: false, erro: 'falha_ao_guardar' };
  }

  const falha = await entregar(pedido.canal, destino, codigo, pedido.nome, pedido.emailPersonalizado);
  if (falha) {
    // Não entregou: queima o desafio para o código não ficar vivo à toa.
    await admin.from('auth_codigos').update({ usado_em: new Date().toISOString() }).eq('id', id);
    return falha;
  }

  console.log('[CODIGO]', pedido.proposito, 'entregue por', pedido.canal, 'para',
    pedido.canal === 'whatsapp' ? mascararNumero(destino) : maskEmail(destino));
  return { ok: true, desafioId: id, expiraEm };
}

const COLUNAS = 'id, proposito, canal, destino, cpf, user_id, nome, codigo_hash, tentativas, expira_em, usado_em, provado_em';

const desafioDaLinha = (row: any): Desafio => ({
  id: row.id, proposito: row.proposito, canal: row.canal,
  destino: row.destino, cpf: row.cpf ?? null, user_id: row.user_id ?? null,
  nome: row.nome ?? null,
});

/*
 * Confere o código SEM fechar nada: quem chama decide se queima (`conferirCodigo`) ou se guarda
 * a prova (`provarCodigo`). Quem compara e conta é o banco, numa operação só
 * (`conferir_codigo_de_acesso`, OS-554): as 5 tentativas de cada código e o teto de códigos
 * ERRADOS por endereço de internet, um contador só para todas as edges. Contar aqui, depois de
 * comparar, deixava dezenas de chamadas ao mesmo tempo conferirem antes de a conta subir.
 * Barrado pelo teto, a resposta é a mesma com o código certo, o errado ou o que não existe, e o
 * código da pessoa continua valendo. Banco fora do ar: recusa (nunca confere sem contar).
 */
async function bateOCodigo(admin: any, desafioId: string, codigo: string, ip: string):
  Promise<{ ok: true; desafio: Desafio } | CodigoRecusado> {
  const id = String(desafioId ?? '').trim().toLowerCase();
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return { ok: false, erro: 'nao_encontrado' };
  const digitos = String(codigo ?? '').replace(/\D/g, '');
  const { data, error } = await admin.rpc('conferir_codigo_de_acesso', {
    _desafio: id, _hash: await sha256Hex(`${id}:${digitos}`), _ip: ip,
  });
  if (error || !data) {
    console.error('[CODIGO] não conferiu', error?.message ?? 'sem resposta');
    return { ok: false, erro: 'rate_limit_unavailable', rateLimit: { allowed: false, retryAfter: 60, unavailable: true } };
  }
  if (data.ok) return { ok: true, desafio: desafioDaLinha(data.desafio) };
  if (data.erro === 'muitos_erros') return { ok: false, erro: 'rate_limited', rateLimit: { allowed: false, retryAfter: data.espere } };
  return { ok: false, erro: data.erro, ...(data.restantes ? { tentativasRestantes: data.restantes } : {}) };
}

/** A resposta de quando o código não passou: 429/503 do teto, ou o motivo com o status da edge. */
export function codigoRecusado(r: CodigoRecusado, corsHeaders: Record<string, string>, status: number): Response {
  if (r.rateLimit) return rateLimitResponse(r.rateLimit, corsHeaders);
  return new Response(JSON.stringify({ ok: false, erro: r.erro, tentativasRestantes: r.tentativasRestantes }),
    { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

/** Fecha o desafio, mas só se ainda estava aberto (duas abas ao mesmo tempo → uma ganha). */
async function queimar(admin: any, id: string): Promise<boolean> {
  const { data } = await admin.from('auth_codigos')
    .update({ usado_em: new Date().toISOString() })
    .eq('id', id).is('usado_em', null)
    .select('id').maybeSingle();
  return !!data;
}

/** Confere o código e queima na mesma hora. É o caminho do login, do reset e do canal. */
export async function conferirCodigo(admin: any, desafioId: string, codigo: string, ip: string): Promise<ResultadoConferencia> {
  const r = await bateOCodigo(admin, desafioId, codigo, ip);
  if (!r.ok) return r;
  if (!(await queimar(admin, r.desafio.id))) return { ok: false, erro: 'queimado' };
  return r;
}

/*
 * Confere o código e guarda a PROVA sem queimar — cadastro novo, onde o código
 * vem antes da senha. Estica o prazo (ver JANELA_PROVA_MIN) para a pessoa ter
 * tempo de escolher a senha sem perder o que já provou.
 */
export async function provarCodigo(admin: any, desafioId: string, codigo: string, ip: string): Promise<ResultadoConferencia> {
  const r = await bateOCodigo(admin, desafioId, codigo, ip);
  if (!r.ok) return r;
  const { data } = await admin.from('auth_codigos')
    .update({
      provado_em: new Date().toISOString(),
      expira_em: new Date(Date.now() + JANELA_PROVA_MIN * 60 * 1000).toISOString(),
    })
    .eq('id', r.desafio.id).is('usado_em', null)
    .select('id').maybeSingle();
  if (!data) return { ok: false, erro: 'queimado' };
  return r;
}

/*
 * Resgata uma prova já dada e queima o desafio. Não recebe código nenhum: o
 * código já foi conferido em `provarCodigo`. Um desafio sem `provado_em` é
 * recusado — não dá para pular a prova chamando direto.
 */
export async function consumirProva(admin: any, desafioId: string): Promise<ResultadoConferencia> {
  const { data: row, error } = await admin.from('auth_codigos')
    .select(COLUNAS).eq('id', desafioId).maybeSingle();
  if (error || !row) return { ok: false, erro: 'nao_encontrado' };
  if (row.usado_em) return { ok: false, erro: 'queimado' };
  if (!row.provado_em) return { ok: false, erro: 'nao_provado' };
  if (new Date(row.expira_em).getTime() < Date.now()) return { ok: false, erro: 'expirado' };
  if (!(await queimar(admin, row.id))) return { ok: false, erro: 'queimado' };
  return { ok: true, desafio: desafioDaLinha(row) };
}

// O e-mail interno de quem só tem WhatsApp mora em ./emailInterno.ts (arquivo
// pequeno, para as edges de pagamento importarem sem carregar o motor).
export { emailInternoSemEmail, ehEmailInterno } from './emailInterno.ts';
