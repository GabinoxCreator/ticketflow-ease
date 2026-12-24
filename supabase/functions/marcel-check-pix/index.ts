// marcel-check-pix — a ÚNICA coisa que aprova um pedido pago por PIX na rota do
// Marcel. É o equivalente ao `mercadopago-webhook`, com uma diferença de peso:
//
//   ⚠️ A API do Marcel NÃO TEM WEBHOOK. Ninguém nos avisa que o cliente pagou.
//   Quem descobre somos nós, consultando. Isso inverte a responsabilidade: no
//   Mercado Pago o provedor empurra e nós validamos; aqui nós puxamos, e se
//   ninguém puxar, o pedido pago fica pendente para sempre.
//
// POR ISSO ESTA FUNÇÃO TEM QUE SER SEGURA DE CHAMAR À VONTADE:
//   · o front consulta a cada 3–5s enquanto o cliente tem o QR na tela;
//   · a promoção passa por `apply_order_approved`, que é idempotente e RECUSA
//     promover pedido sem tickets — chamar dez vezes aprova uma vez só;
//   · pedido em estado terminal não é reprocessado.
//
// Só `status === "3"` libera venda. `aprovado:true` sozinho não basta: a doc é
// explícita que a decisão é pelo status, e 5/6/7 são cancelado/estornado/erro.
//
// CARTÃO TAMBÉM PASSA POR AQUI (OS-551): a página do pedido chama esta função
// enquanto o pedido está pendente, e um cartão fica pendente quando a emissão falhou
// ou a cobrança não respondeu. Aprovado pelo nosso registro, emite na hora, sem
// perguntar a ninguém; em dúvida, pergunta pelo `/reconcile` (ver `dinheiroAprovado.ts`).

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { consultarPix, reconciliar, PAGO, MarcelIndisponivel } from "../_shared/marcel.ts";
import { conferirIdSoDestePedido, recusarPromocao } from "../_shared/conferePagamento.ts";
import { bancoJaAprovou, emitirAprovado, lerConsultaDoCartao, registrarAprovacao, sinalizarPagoSemEntrega } from "../_shared/dinheiroAprovado.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const log = (step: string, d?: unknown) =>
  console.log(`[MARCEL-CHECK-PIX] ${step}${d ? ` - ${JSON.stringify(d)}` : ''}`);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const { orderId } = await req.json().catch(() => ({}));
    if (!orderId) return json({ error: 'orderId obrigatório' }, 400);

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const { data: order } = await admin
      .from('orders')
      .select('id, status, provider_transaction_id, payment_method, total_amount, provider_authorization_code, mp_status_detail, review_status')
      .eq('id', orderId)
      .maybeSingle();

    if (!order) return json({ error: 'Pedido não encontrado' }, 404);

    // Já pago: responde na hora, sem bater na API. O front pergunta muito.
    if (order.status === 'paid') {
      return json({ paid: true, pago: true, status: PAGO, jaEstavaPago: true });
    }
    // Terminal: não reprocessa. Reabrir pedido cancelado por consulta seria
    // ressuscitar venda que alguém encerrou de propósito.
    if (['cancelled', 'expired', 'failed', 'refunded'].includes(order.status)) {
      return json({ paid: false, pago: false, status: null, encerrado: true, situacao: order.status });
    }

    const ehCartao = order.payment_method === 'card';
    const jaAprovado = bancoJaAprovou(order);
    // Cartão aprovado que não tem como emitir já está na mesa da casa: a tela pergunta a cada
    // 5 s e gravaria a mesma recusa na auditoria a cada vez.
    if (jaAprovado && order.review_status) {
      return json({ paid: true, pago: true, status: PAGO, promovido: false, erro: 'pedido_inconsistente' }, 409);
    }
    let status: string = PAGO;
    if (!jaAprovado) {
      let resp;
      // `/checkpix` é a consulta do PIX: cartão, nunca por ela.
      if (order.provider_transaction_id && !ehCartao) {
        resp = await consultarPix(order.provider_transaction_id);
      } else {
        // Sem o id da transação (queda no meio da criação), ainda dá para achar a
        // venda pelo purchaseId — que é justamente o id do pedido. É para isso que
        // ele vai em toda cobrança.
        log('Sem transaction_id, reconciliando pelo pedido', { orderId });
        resp = await reconciliar(order.id);
      }

      status = String(resp?.status ?? '');
      log('Resposta da API', { orderId, status, aprovado: resp?.aprovado });
      if (ehCartao && lerConsultaDoCartao(resp).veredito === 'pago') {
        await registrarAprovacao(admin, order.id, resp);
        status = PAGO;
      }

      if (status !== PAGO) {
        // 1 = pendente (siga consultando). 5/6/7 = cancelado/estornado/erro.
        // NÃO marco o pedido como falho aqui: a expiração tem rotina própria, e
        // um erro momentâneo da API não pode matar uma venda que talvez seja paga
        // um minuto depois.
        return json({ paid: false, pago: false, status: status || null });
      }
    }

    // OS-265: pago pelo id gravado no pedido? Esse id não pode estar em OUTRO
    // pedido (um pagamento libera um pedido só). O Marcel não devolve de quem é
    // o pagamento nem o valor, então é isto que dá para conferir. Sem o id, a
    // consulta foi pelo purchaseId (= este pedido): o próprio Marcel amarrou.
    if (order.provider_transaction_id) {
      const conferencia = await conferirIdSoDestePedido(admin, order.id, String(order.provider_transaction_id));
      if (!conferencia.ok) {
        if (conferencia.motivo === 'conferencia_indisponivel') {
          // Não deu para conferir agora: o front continua consultando.
          return json({ paid: false, pago: false, indefinido: true }, 503);
        }
        // Não promove e não diz "pago" para a tela. Vai para análise humana
        // (bandeira "pago sem entrega" + aviso à gestão), uma vez só: a tela
        // pergunta de novo a cada 5 s e não regrava nada.
        await recusarPromocao(admin, {
          orderId: order.id, situacao: order.status, valor: order.total_amount,
          source: 'marcel-check-pix', paymentId: String(order.provider_transaction_id),
          recusa: conferencia, bandeira: true,
        });
        log('Promoção recusada: id de pagamento também está em outro pedido', { orderId, ...conferencia.detalhe });
        return json({ paid: false, pago: false, status, promovido: false, erro: 'pagamento_em_conferencia' }, 409);
      }
    }

    // Pago. A promoção passa pela RPC transacional de sempre — nunca um
    // UPDATE status='paid' na mão, que promoveria pedido sem ticket.
    // O wrapper é o certo aqui (e não a RPC crua) porque a confirmação por
    // e-mail DEVE sair nesta venda; ele já é fail-soft quanto ao envio.
    // O campo é do tempo do Mercado Pago, mas guarda o id da transação do
    // provedor — aqui, o do Marcel.
    const paymentId = String(order.provider_transaction_id ?? order.id);
    const emissao = await emitirAprovado(admin, { orderId: order.id, paymentId, source: 'marcel-check-pix' });

    if (emissao.situacao === 'falhou') {
      // Dinheiro entrou e a promoção falhou: é o caso que NUNCA pode passar em
      // silêncio. O wrapper já auditou; devolvo erro para o front insistir.
      return json({ paid: true, pago: true, status, promovido: false, erro: 'falha_ao_promover' }, 500);
    }

    // A RPC recusou promover (pedido sem tickets, ou já terminal).
    // Ela audita sozinha; aqui a resposta precisa ser honesta com o front.
    if (emissao.situacao === 'recusada') {
      // Mesmo caso do reconciliador: o cliente PAGOU e o pedido não pode ser
      // promovido. Levanta a bandeira que o painel do produtor mostra em
      // vermelho e avisa a casa, senão o caso morre na auditoria que ninguém lê.
      await sinalizarPagoSemEntrega(admin, {
        orderId: order.id, paymentId, valor: order.total_amount,
        situacao: emissao.estava ?? order.status, source: 'marcel-check-pix',
      });
      log('Promoção recusada pela RPC', { orderId, emissao });
      return json({ paid: true, pago: true, status, promovido: false, erro: 'pedido_inconsistente' }, 409);
    }

    log('Pedido aprovado', { orderId, primeira: emissao.primeira });
    return json({
      paid: true, pago: true, status, promovido: true,
      // Chamar de novo devolve first_transition=false: é a idempotência à mostra.
      primeiraVez: emissao.primeira,
    });

  } catch (e) {
    if (e instanceof MarcelIndisponivel) {
      return json({ paid: false, pago: false, erro: 'pagamento_indisponivel' }, 503);
    }
    // Timeout/rede: NÃO é "não pago". Devolvo indefinido de propósito, para o
    // front continuar consultando em vez de concluir que a venda falhou.
    log('Erro na consulta', { msg: e instanceof Error ? e.message : String(e) });
    return json({ paid: false, pago: false, indefinido: true }, 503);
  }
});
