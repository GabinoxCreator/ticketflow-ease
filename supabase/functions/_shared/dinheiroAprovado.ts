// dinheiroAprovado: o que fazer depois que o cartão foi APROVADO (OS-551, 23/12/2026).
//
// O BURACO (check-up de 22/12, achados S1 e S2)
//   O banco aprovava e a emissão do ingresso dava erro (um soluço do nosso banco de dados).
//   O tratamento de erro marcava o pedido como `failed`: cliente cobrado, sem ingresso, e
//   nenhuma rotina olhava mais para ele, porque só pedido pendente vira pago. E quando o
//   pedido já estava encerrado, a bandeira "pago sem entrega" só pegava poltrona.
//
// A REGRA
//   Aprovou, o pedido nunca mais vira `failed` nem `expired` sozinho, e a vaga não volta.
//   Ou o ingresso sai, ou o pedido fica pendente e a rotina de cada minuto tenta de novo,
//   ou a casa é avisada. Nunca some.
//
// COMO SABEMOS QUE APROVOU
//   Pelo NOSSO registro, gravado na hora da resposta (`registrarAprovacao`), e não por
//   pergunta ao provedor: a doc da API promete `status: "3"` no `/reconcile`, mas nos 423
//   pedidos de cartão perguntados até 23/12/2026 ele nunca veio. A pergunta fica só para o
//   cartão EM DÚVIDA (a cobrança não respondeu), lida por `lerConsultaDoCartao`.
//
// Nada aqui lança: roda no meio de fluxo de dinheiro.
//
// Quem usa: marcel-process-card, marcel-charge-seat-card, marcel-check-pix,
// marcel-reconcile e expire-pending-orders. Mexeu aqui, redeploy nomeado das cinco.
// (A confirmação atrasada da maquininha tem função própria no banco:
// `confirmar_porta_atrasado`, chamada pela collaborator-confirm-payment.)

import { applyOrderApproved } from './applyOrderApproved.ts';
import { avisarCasa } from './avisarCasa.ts';
import { avisarGestao } from './avisarGestao.ts';
import { motivoSemResposta } from './motivoDaFalha.ts';
import { sendOrderConfirmationEmailSafe } from './orderConfirmationEmail.ts';
import type { RespostaConsulta } from './marcel.ts';

const SYSTEM_ACTOR = '95628c4a-8040-44ed-83c5-d6a5b8793926';

/** Por quanto tempo se tenta emitir um cartão aprovado: a janela da `marcel-reconcile`. */
export const HORAS_PARA_EMITIR = 48;

const log = (passo: string, d?: unknown) =>
  console.log(`[DINHEIRO-APROVADO] ${passo}${d ? ` - ${JSON.stringify(d)}` : ''}`);

const texto = (e: unknown) => String((e as { message?: string })?.message ?? e).slice(0, 300);

export const emReais = (v: unknown) =>
  Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---- O registro da aprovação -------------------------------------------------------------

/** A frase do provedor diz que passou? ("Pagamento Autorizado", nunca "não autorizado") */
function dizAutorizado(frase: unknown): boolean {
  const t = String(frase ?? '');
  // O começo que `motivoDaFalha` põe em tudo o que NÃO passou.
  if (/^(recusa|indisponivel|erro) ·/.test(t)) return false;
  return /autorizad|aprovad/i.test(t) && !/n[aã]o /i.test(t);
}

/** O banco já aprovou este cartão, pelo que a cobrança deixou gravado no pedido? */
export function bancoJaAprovou(o: {
  payment_method?: string | null;
  provider_authorization_code?: string | null;
  mp_status_detail?: string | null;
}): boolean {
  if (o.payment_method !== 'card') return false;
  const frase = String(o.mp_status_detail ?? '');
  if (frase.startsWith('recusa ·')) return false;
  return !!o.provider_authorization_code || frase.startsWith('aprovado ·') || dizAutorizado(frase);
}

/**
 * Grava a prova de que o banco aprovou, ANTES de emitir: id da transação, código de
 * autorização (o que se cita numa contestação) e a frase do provedor. Estica o prazo do
 * pedido, para a rotina que vence pedidos não passar por ele enquanto a emissão é tentada.
 * Vale para a resposta da cobrança e para a da consulta de um cartão em dúvida. Devolve
 * `false` quando nem isto gravou: quem cobrou chama `naoPerderAprovacao`.
 */
export async function registrarAprovacao(
  admin: any,
  orderId: string,
  prov: { transactionId?: number | string; authorizationCode?: string | null; message?: string },
): Promise<boolean> {
  const frase = String(prov.message ?? '').trim();
  const campos = {
    ...(prov.transactionId ? { provider_transaction_id: String(prov.transactionId) } : {}),
    ...(prov.authorizationCode ? { provider_authorization_code: String(prov.authorizationCode) } : {}),
    mp_status_detail: dizAutorizado(frase) ? frase : `aprovado · ${frase || 'sem frase na resposta'}`,
    expires_at: new Date(Date.now() + HORAS_PARA_EMITIR * 3_600_000).toISOString(),
  };
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const { error } = await admin.from('orders').update(campos).eq('id', orderId);
      if (!error) return true;
      log('Aprovação não gravada', { orderId, tentativa, msg: texto(error) });
    } catch (e) {
      log('Aprovação não gravada', { orderId, tentativa, msg: texto(e) });
    }
    if (tentativa < 3) await new Promise((r) => setTimeout(r, 300 * tentativa));
  }
  return false;
}

/**
 * Aprovou, não emitiu e a prova não ficou gravada: o nosso banco não respondeu. Tenta mais
 * uma vez agora, segundos depois. Se ainda assim não gravar, a prova vai no aviso à casa, que
 * mora em outro banco. Sem isto o pedido seria tratado como cartão em dúvida e o lugar
 * voltaria para a venda no vencimento.
 */
export async function naoPerderAprovacao(
  admin: any,
  a: { orderId: string; valor: unknown; prov: Parameters<typeof registrarAprovacao>[2]; source: string },
): Promise<void> {
  if (await registrarAprovacao(admin, a.orderId, a.prov)) return;
  await avisarGestao({
    tipo: 'pagamento',
    titulo: `Pago e nada gravado: ${emReais(a.valor)}`,
    mensagem: `O banco aprovou o cartão e o nosso sistema não respondeu: nem o ingresso saiu, nem a`
      + ` aprovação ficou gravada. Conferir o pedido ${a.orderId} (${a.source}). Transação`
      + ` ${a.prov.transactionId ?? 'sem número'}, autorização ${a.prov.authorizationCode ?? 'sem código'}.`,
    referencia: a.orderId,
  });
}

/**
 * A cobrança ficou em dúvida: o que gravar no pedido, que segue pendente. O número da
 * transação, quando a resposta trouxe um, é por onde a casa acha a compra na Safe2Pay.
 */
export function camposDaDuvida(erro: unknown): Record<string, string> {
  const transacao = (erro as { transactionId?: string } | null)?.transactionId;
  return {
    mp_status_detail: motivoSemResposta(erro),
    ...(transacao ? { provider_transaction_id: transacao } : {}),
  };
}

// ---- A emissão ---------------------------------------------------------------------------

export type Emissao =
  /** Pedido pago e ingresso válido (`primeira`: foi esta chamada que emitiu). */
  | { situacao: 'emitido'; primeira: boolean }
  /** A função do banco não promove: pedido encerrado, ou sem ingresso. Vai para a casa. */
  | { situacao: 'recusada'; estava: string | null }
  /** Deu erro. O pedido fica como está e a próxima rodada tenta de novo. */
  | { situacao: 'falhou'; erro: string };

/** Promove o pedido pela `apply_order_approved` de sempre e diz, sem lançar, como ficou. */
export async function emitirAprovado(
  admin: any,
  a: { orderId: string; paymentId: string; source: string },
): Promise<Emissao> {
  try {
    const r = await applyOrderApproved(admin, { orderId: a.orderId, mpPaymentId: a.paymentId, source: a.source });
    if (r.mismatch) return { situacao: 'recusada', estava: r.order_status ?? null };
    return { situacao: 'emitido', primeira: r.first_transition };
  } catch (e) {
    // O banco pode ter gravado e só a RESPOSTA ter se perdido: pergunta como o pedido
    // ficou antes de dizer que falhou. O e-mail é idempotente (não sai duas vezes).
    try {
      const { data } = await admin.from('orders').select('status').eq('id', a.orderId).maybeSingle();
      if (data?.status === 'paid') {
        await sendOrderConfirmationEmailSafe(admin, { orderId: a.orderId, source: a.source });
        return { situacao: 'emitido', primeira: false };
      }
    } catch (_) { /* fica como falhou */ }
    log('Emissão falhou com o cartão aprovado: pedido fica pendente', { orderId: a.orderId, source: a.source, msg: texto(e) });
    return { situacao: 'falhou', erro: texto(e) };
  }
}

// ---- A pergunta ao provedor, para o cartão em dúvida -------------------------------------

export type Consulta = { veredito: 'pago' | 'nao_pago' | 'sem_veredito'; detalhe: string };

/**
 * Lê a resposta do `/reconcile` de uma compra no CARTÃO. Vale o `status` da doc (3 pago;
 * 5, 6 e 7 cancelado, estornado, erro) e, quando ele não vem, `aprovado: true` junto com a
 * frase de autorizado. Qualquer outra coisa é "não sei", nunca "não pago". O `detalhe` vai
 * para o registro e para o aviso, para a gente enfim conhecer o formato de verdade.
 */
export function lerConsultaDoCartao(r: RespostaConsulta | null | undefined): Consulta {
  const status = String(r?.status ?? '');
  const detalhe = JSON.stringify({
    aprovado: r?.aprovado, status: r?.status, message: r?.message, error: r?.error,
    campos: Object.keys(r ?? {}).join(','),
  }).slice(0, 200);
  if (status === '3') return { veredito: 'pago', detalhe };
  if (['5', '6', '7'].includes(status)) return { veredito: 'nao_pago', detalhe };
  if (!status && !r?.error && r?.aprovado === true && dizAutorizado(r?.message)) {
    return { veredito: 'pago', detalhe };
  }
  return { veredito: 'sem_veredito', detalhe };
}

// ---- Os avisos à casa --------------------------------------------------------------------
//
// Sino e celular pela gestão. Pedido MARCADO avisa por `avisarCasa`, que tem segunda chance se
// a gestão estiver fora; os outros dois avisos daqui não têm marca e cuidam da própria repetição.

const COMO_ESTAVA: Record<string, string> = {
  expired: 'o pedido já tinha vencido', failed: 'o pedido já estava recusado',
  cancelled: 'o pedido já estava cancelado', pending: 'o pedido não tem ingresso para emitir',
  paid: 'o pedido está pago, mas não tem ingresso',
};

/**
 * PAGO E SEM INGRESSO: marca o pedido para a casa (bandeira `paid_no_delivery`, que o painel
 * e a conferência do dia leem) e avisa. Uma vez por pedido: só avisa a chamada que marcou.
 * Devolve se foi esta.
 */
export async function sinalizarPagoSemEntrega(
  admin: any,
  a: { orderId: string; paymentId: string; valor: unknown; situacao: string; source: string; porque?: string },
): Promise<boolean> {
  try {
    // ⚠️ `rpc` não lança em erro do banco: sem ler `error` e `data`, o registro dizia
    // "sinalizado" mesmo quando nada tinha sido marcado (era assim até a OS-551).
    const { data: marcou, error } = await admin.rpc('flag_order_paid_no_delivery', {
      _order_id: a.orderId,
      _mp_payment_id: a.paymentId,
      _transaction_amount: Number(a.valor ?? 0),
      _order_status: a.situacao,
    });
    if (error) {
      log('FALHA ao marcar pago sem entrega', { orderId: a.orderId, source: a.source, msg: texto(error) });
      return false;
    }
    if (!marcou) {
      log('Pago sem entrega: já estava marcado ou foi entregue no meio', { orderId: a.orderId, source: a.source });
      return false;
    }
    log('Marcado pago sem entrega', { orderId: a.orderId, source: a.source });
    await avisarCasa(admin, a.orderId, {
      titulo: `Pago sem ingresso: ${emReais(a.valor)}`,
      mensagem: `O pagamento foi confirmado e o ingresso não saiu: `
        + `${a.porque ?? COMO_ESTAVA[a.situacao] ?? 'o pedido já estava encerrado'}.`
        + ` Decidir: entregar o ingresso ou devolver o dinheiro. Pedido ${a.orderId} (${a.source}).`,
    });
    return true;
  } catch (e) {
    log('FALHA ao marcar pago sem entrega', { orderId: a.orderId, source: a.source, msg: texto(e) });
    return false;
  }
}

/**
 * CARTÃO SEM RESPOSTA: a cobrança não respondeu, o provedor não soube dizer, e o prazo do
 * pedido acabou. Ninguém sabe se cobrou: vai para a casa conferir na Safe2Pay. Uma vez por
 * pedido. `c_conferencia`: só a casa vê (não é certo que foi pago). `cobranca` é o que a
 * cobrança respondeu (o motivo gravado no pedido) e `detalhe`, o que a consulta respondeu.
 */
export async function avisarCartaoEmDuvida(
  admin: any,
  a: {
    orderId: string; valor: unknown; situacao: string; source: string; detalhe: string;
    transacao?: string | null; cobranca?: string | null;
  },
): Promise<boolean> {
  try {
    const agora = new Date().toISOString();
    const { data: marcou, error } = await admin.from('orders')
      .update({
        review_status: 'paid_no_delivery',
        review_flagged_at: agora,
        review_reason: {
          motivo: 'conferência: cartão sem resposta do provedor, conferir na Safe2Pay se cobrou',
          flavor: 'c_conferencia', order_status: a.situacao, source: a.source, detected_at: agora,
        },
      })
      .eq('id', a.orderId).is('review_status', null)
      .select('id').maybeSingle();
    if (error || !marcou) {
      if (error) log('FALHA ao marcar cartão em dúvida', { orderId: a.orderId, msg: texto(error) });
      return false;
    }
    await admin.from('audit_logs').insert({
      actor_id: SYSTEM_ACTOR, action: 'cartao_em_duvida_para_conferir', target_type: 'order', target_id: a.orderId,
      metadata: { source: a.source, order_status: a.situacao, resposta: a.detalhe, cobranca: a.cobranca ?? null },
    });
    await avisarCasa(admin, a.orderId, {
      titulo: `Cartão sem resposta do provedor: ${emReais(a.valor)}`,
      mensagem: `Não deu para saber se o cartão foi cobrado, e o pedido venceu sem ingresso.`
        + ` Conferir na Safe2Pay ${a.transacao ? `pela transação ${a.transacao}` : 'pelo valor e pela hora'}`
        + ` antes de entregar o ingresso ou devolver o dinheiro. Pedido ${a.orderId}.`
        + ` Cobrança: ${String(a.cobranca ?? 'sem registro').replace(/^indisponivel · /, '')}.`
        + ` Consulta: ${a.detalhe}`,
    });
    return true;
  } catch (e) {
    log('FALHA ao avisar cartão em dúvida', { orderId: a.orderId, msg: texto(e) });
    return false;
  }
}

/** Gravada na auditoria a cada emissão que falha (`applyOrderApproved.ts` e a rota da porta). */
export const ACAO_EMISSAO_FALHOU = 'apply_order_approved_failed';
const ACAO_EMISSAO_FALHANDO = 'pago_e_emissao_falhando_avisado';
/** Emissão que falha uma vez se resolve na rodada seguinte. Passado isto, avisa a casa. */
const AVISA_EMISSAO_APOS_MIN = 10;

/**
 * PAGO E A EMISSÃO CONTINUA DANDO ERRO há dez minutos, contados da PRIMEIRA falha (a idade do
 * pedido não serve: um Pix pode ser pago meia hora depois de nascer). Um aviso por pedido, sem
 * bandeira: a rotina segue tentando e, quando emitir, não sobra nada para limpar. Anota antes
 * de mandar (duas rodadas no mesmo minuto não avisam duas vezes) e anota também quando o aviso
 * não saiu, para a próxima mandar de novo.
 */
export async function avisarEmissaoFalhando(
  admin: any,
  a: { orderId: string; valor: unknown; erro: string },
): Promise<boolean> {
  try {
    const { data: primeira } = await admin.from('audit_logs').select('created_at')
      .eq('target_id', a.orderId).eq('action', ACAO_EMISSAO_FALHOU)
      .order('created_at', { ascending: true }).limit(1).maybeSingle();
    const minutos = primeira ? Math.floor((Date.now() - Date.parse(primeira.created_at)) / 60_000) : 0;
    if (minutos < AVISA_EMISSAO_APOS_MIN) return false;

    const { data: ja, error } = await admin.from('audit_logs').select('action')
      .eq('target_id', a.orderId).in('action', [ACAO_EMISSAO_FALHANDO, `${ACAO_EMISSAO_FALHANDO}_nao_saiu`]);
    if (error) return false;
    const tentados = (ja ?? []).filter((x: any) => x.action === ACAO_EMISSAO_FALHANDO).length;
    const perdidos = (ja ?? []).length - tentados;
    if (tentados > perdidos) return false; // um deles saiu
    const anotar = (action: string) => admin.from('audit_logs').insert({
      actor_id: SYSTEM_ACTOR, action, target_type: 'order', target_id: a.orderId,
      metadata: { minutos, erro: a.erro },
    });
    const { error: naoAnotou } = await anotar(ACAO_EMISSAO_FALHANDO);
    if (naoAnotou) return false;
    const saiu = await avisarGestao({
      tipo: 'pagamento',
      titulo: `Pago e o ingresso não sai: ${emReais(a.valor)}`,
      mensagem: `O pagamento está confirmado e a emissão dá erro há ${minutos} min. O sistema continua`
        + ` tentando e o lugar está guardado. Pedido ${a.orderId}. Erro: ${a.erro}`,
      referencia: a.orderId,
    });
    if (!saiu) await anotar(`${ACAO_EMISSAO_FALHANDO}_nao_saiu`);
    return saiu;
  } catch (e) {
    log('FALHA ao avisar emissão falhando', { orderId: a.orderId, msg: texto(e) });
    return false;
  }
}
