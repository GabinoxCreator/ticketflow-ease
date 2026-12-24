// avisarCasa: o aviso de pedido que a casa precisa resolver, com segunda chance (OS-551, 23/12/2026).
//
// Pedido pago que ficou sem ingresso ganha a marca `paid_no_delivery` e a casa recebe um aviso
// no sino e no celular (`avisarGestao`, tipo 'pagamento', o mesmo canal do vigia). A marca se
// põe uma vez só, e o aviso saía junto com ela: se a gestão, que é outro sistema, estivesse
// fora naquele segundo, o aviso se perdia e ninguém ficava sabendo.
//
// A REGRA: pedido marcado porque o ingresso não saiu tem aviso que SAIU. Cada aviso fica anotado
// em `audit_logs`, e a `marcel-reconcile`, de minuto em minuto, manda de novo para o pedido que
// ainda não tem um, inclusive quando quem marcou caiu antes de avisar.
//
// ⚠️ A MARCA TEM VÁRIOS DONOS, e nem todos falam de ingresso que não saiu. O que separa é o
// `review_reason.flavor` (`FAMILIAS`, abaixo). Todos os que marcam, até 23/12/2026:
//   ENTRAM na segunda chance
//   · `b_terminal`, pago e sem ingresso: `sinalizarPagoSemEntrega` (dinheiroAprovado.ts), a
//     maquininha atrasada (`confirmar_porta_atrasado`, no banco) e a aprovação atrasada da
//     `mercadopago-webhook`. As três marcam pela função `flag_order_paid_no_delivery`.
//   · `c_conferencia`, não se sabe se ESTE pedido foi pago: `avisarCartaoEmDuvida`
//     (dinheiroAprovado.ts) e `recusarPromocao` (conferePagamento.ts).
//   NÃO ENTRAM (marcam sem `flavor` e têm aviso próprio)
//   · `marcel-vigia-estornos` e o estorno ou contestação da `mercadopago-webhook`: venda paga e
//     entregue cujo dinheiro já VOLTOU. "Entregar ou devolver" ali faria a casa pagar duas vezes.
//   · a casa, à mão: quem marcou já sabe.
// Marca nova: dê a ela um `flavor` e decida aqui se entra.
//
// Quem usa: dinheiroAprovado.ts, conferePagamento.ts, collaborator-confirm-payment e
// marcel-reconcile. Mexeu aqui, redeploy nomeado de marcel-process-card,
// marcel-charge-seat-card, marcel-check-pix, marcel-reconcile, expire-pending-orders e
// collaborator-confirm-payment.

import { avisarGestao } from './avisarGestao.ts';

const SYSTEM_ACTOR = '95628c4a-8040-44ed-83c5-d6a5b8793926';
const SAIU = 'aviso_a_casa';
const NAO_SAIU = 'aviso_a_casa_nao_saiu';
/** Por quanto tempo se insiste num aviso que não saiu. */
const HORAS_DE_INSISTENCIA = 48;

export interface AvisoDaCasa { titulo: string; mensagem: string }

/** As marcas que pedem aviso, e o que a casa lê quando quem marcou não deixou o texto anotado. */
const FAMILIAS: Record<string, { titulo: string; fazer: string }> = {
  b_terminal: {
    titulo: 'Pago sem ingresso',
    fazer: 'Decidir: entregar o ingresso ou devolver o dinheiro.',
  },
  c_conferencia: {
    titulo: 'Conferir se foi pago',
    fazer: 'Não é certo que este pedido foi pago: conferir no provedor do pagamento antes de'
      + ' entregar o ingresso ou devolver o dinheiro.',
  },
};

const log = (passo: string, d?: unknown) =>
  console.log(`[AVISAR-CASA] ${passo}${d ? ` - ${JSON.stringify(d)}` : ''}`);

async function anotar(admin: any, orderId: string, action: string, a: AvisoDaCasa) {
  try {
    const { error } = await admin.from('audit_logs').insert({
      actor_id: SYSTEM_ACTOR, action, target_type: 'order', target_id: orderId, metadata: a,
    });
    if (error) log('Aviso não anotado', { orderId, action, msg: error.message });
  } catch (e) {
    log('Aviso não anotado', { orderId, action, msg: e instanceof Error ? e.message : String(e) });
  }
}

/**
 * Avisa a casa sobre um pedido que acabou de ser marcado. Se não sair, o texto fica guardado
 * para `reenviarAvisos`. Nunca lança: roda no meio de fluxo de dinheiro.
 */
export async function avisarCasa(admin: any, orderId: string, a: AvisoDaCasa): Promise<boolean> {
  const saiu = await avisarGestao({ tipo: 'pagamento', ...a, referencia: orderId });
  await anotar(admin, orderId, saiu ? SAIU : NAO_SAIU, a);
  return saiu;
}

/**
 * Destes pedidos, os já entregues: pagos e com ingresso de pé, ou produto. Ingresso de pé em
 * pedido que não está pago não conta: a catraca não o aceita. `null`: não deu para ler.
 */
async function jaEntregues(admin: any, pedidos: any[]): Promise<Set<string> | null> {
  const pagos = pedidos.filter((o) => o.status === 'paid').map((o) => o.id);
  if (pagos.length === 0) return new Set();
  const [ingressos, produtos] = await Promise.all([
    admin.from('tickets').select('order_id').in('order_id', pagos).in('status', ['valid', 'used']),
    admin.from('order_product_items').select('order_id').in('order_id', pagos),
  ]);
  const erro = ingressos.error ?? produtos.error;
  if (erro) {
    log('Não deu para ler o que já foi entregue', { msg: erro.message });
    return null;
  }
  return new Set([...(ingressos.data ?? []), ...(produtos.data ?? [])].map((x: any) => x.order_id));
}

/** O aviso que não saiu na hora, dito como atrasado: quem lê precisa saber que o caso é velho. */
function avisoAtrasado(o: any, guardado?: AvisoDaCasa): AvisoDaCasa {
  const familia = FAMILIAS[o.review_reason?.flavor];
  const valor = Number(o.total_amount ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const marcado = new Date(o.review_flagged_at).toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  return {
    titulo: guardado?.titulo ?? `${familia.titulo}: ${valor}`,
    mensagem: `Aviso atrasado: pedido marcado em ${marcado}. Se a casa já resolveu, pode ignorar. `
      + (guardado?.mensagem ?? `Motivo: ${o.review_reason?.motivo ?? 'não anotado'}. ${familia.fazer} Pedido ${o.id}.`),
  };
}

/**
 * A segunda chance: pedido marcado e sem aviso que saiu. Devolve quantos saíram agora.
 *
 * Tenta na rodada seguinte e depois nos minutos 1, 2, 4, 8, 16... contados da marca, e não a
 * cada minuto: a gestão pode ter gravado o aviso e só a resposta ter se perdido, e aí cada
 * tentativa é mais um toque no celular.
 *
 * NÃO SAI para o que o banco mostra resolvido: marca tirada, dinheiro devolvido ou contestado
 * (`refunded`, `charged_back`) e pedido já entregue. Aviso atrasado ali só faria alguém devolver
 * duas vezes. Cancelado NÃO conta como resolvido: o produtor cancela pelo painel um pedido pago,
 * e o dinheiro continua com a casa. Devolução feita à mão o banco não mostra: por isso o texto
 * diz de quando é a marca. Nunca lança.
 */
export async function reenviarAvisos(admin: any): Promise<number> {
  let sairam = 0;
  try {
    const agora = Date.now();
    const { data: marcados, error } = await admin.from('orders')
      .select('id, status, total_amount, review_flagged_at, review_reason')
      .eq('review_status', 'paid_no_delivery')
      .in('review_reason->>flavor', Object.keys(FAMILIAS))
      .gte('review_flagged_at', new Date(agora - HORAS_DE_INSISTENCIA * 3_600_000).toISOString())
      .not('status', 'in', '(refunded,charged_back)')
      .order('review_flagged_at', { ascending: false })
      .limit(100);
    if (error) {
      log('Não deu para ler os pedidos marcados', { msg: error.message });
      return 0;
    }
    const minutos = (o: any) => Math.round((agora - Date.parse(o.review_flagged_at)) / 60_000);
    const daVez = (marcados ?? []).filter((o: any) => (minutos(o) & (minutos(o) - 1)) === 0); // 0, 1, 2, 4, 8...
    if (daVez.length === 0) return 0;

    const { data: notas, error: semNotas } = await admin.from('audit_logs')
      .select('target_id, action, created_at, metadata')
      .in('target_id', daVez.map((o: any) => o.id)).in('action', [SAIU, NAO_SAIU]);
    if (semNotas) {
      log('Não deu para ler os avisos anteriores', { msg: semNotas.message });
      return 0;
    }
    // Só conta o aviso DESTA marca: a casa pode ter tirado a anterior e o caso voltado. Dez
    // segundos de folga, porque a hora da marca pode vir do relógio da edge.
    const notasDaMarca = (o: any) => (notas ?? []).filter((n: any) => n.target_id === o.id
      && Date.parse(n.created_at) >= Date.parse(o.review_flagged_at) - 10_000);
    const semAviso = daVez.filter((o: any) => {
      const desta = notasDaMarca(o);
      // Marcado há segundos e nada anotado: quem marcou ainda está mandando o aviso.
      return desta.length === 0 ? minutos(o) >= 1 : !desta.some((n: any) => n.action === SAIU);
    });
    const entregues = await jaEntregues(admin, semAviso);
    if (!entregues) return 0;

    let falhas = 0;
    for (const o of semAviso) {
      if (entregues.has(o.id)) continue;
      const aviso = avisoAtrasado(o, notasDaMarca(o)[0]?.metadata);
      if (await avisarGestao({ tipo: 'pagamento', ...aviso, referencia: o.id })) {
        await anotar(admin, o.id, SAIU, aviso);
        sairam++;
        log('Aviso que não tinha saído, saiu agora', { orderId: o.id });
      } else if (++falhas >= 2) {
        break; // a gestão segue fora: fica para a próxima vez
      }
    }
  } catch (e) {
    log('Falha ao reenviar avisos (não fatal)', { msg: e instanceof Error ? e.message : String(e) });
  }
  return sairam;
}
