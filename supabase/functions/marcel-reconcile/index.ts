// marcel-reconcile — varre pedidos em dúvida e confirma os que foram pagos.
//
// POR QUE ISTO É OBRIGATÓRIO, E NÃO UM EXTRA
//   A API do Marcel não tem webhook. A confirmação depende de ALGUÉM consultar.
//   Enquanto o cliente está com o QR na tela, quem consulta é o navegador dele.
//   Mas o caso comum é justamente o outro: ele paga pelo app do banco, fecha a
//   aba e vai dormir. Ninguém mais pergunta — e o pedido pago fica pendente para
//   sempre, com o dinheiro na conta e o ingresso não emitido.
//
//   No Mercado Pago esse buraco não existia porque o webhook empurrava a
//   confirmação. Aqui, esta função É o webhook.
//
// O QUE ELA VARRE
//   Pedidos com transação registrada no provedor que ainda não viraram pagos —
//   incluindo os já EXPIRADOS no nosso lado. Esse é o caso mais perigoso:
//   expirou aqui, mas o cliente pagou lá.
//
// SÓ COMPRA DO SITE, E NENHUM PEDIDO INVISÍVEL (OS-245, 21/10/2026)
//   Em 15/10 os testes de R$ 1,12 da maquininha lotaram 39 dos 40 lugares do
//   lote (que pegava os MAIS ANTIGOS) e a compra real de uma cliente ficou de
//   fora. Agora entra só `sale_origin = 'online'`: maquininha e totem
//   (`smartpos`) cobram no SiTef, manual e cortesia nascem pagos; nenhum deles
//   passa pelo Marcel. E quem cabe no lote sai de `fila.ts`: pendente primeiro,
//   o resto em rodízio, para nenhum pedido ficar de fora se a fila crescer.
//
// CARTÃO APROVADO QUE NÃO VIROU INGRESSO (OS-551, 23/12/2026)
//   A cobrança passou e a emissão deu erro: o pedido fica pendente, com a prova da
//   aprovação gravada nele. Esta rotina emite na rodada seguinte SEM perguntar ao
//   Marcel, porque a consulta dele não confirma cartão (0 de 423 respostas com
//   `status` até 23/12). Emissão que segue falhando por 10 minutos avisa a casa.
//   Também é daqui que sai de novo o aviso à casa que se perdeu porque a gestão estava
//   fora (`reenviarAvisos`: só as marcas de ingresso que não saiu).
//
// Chamada por cron. verify_jwt=false + segredo próprio no header, como o
// facial-resync: é rotina de servidor, não rota de usuário.
//
// ⚠️ O vigia do relógio (`relogio_do_pix_saude`, no banco) lê `ok`,
// `verificados` e `indefinidos` desta resposta para saber se a rotina e o
// Marcel estão vivos. Não mudar o sentido desses três campos: eles contam só
// quem foi PERGUNTADO ao Marcel.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { consultarPix, reconciliar, PAGO, MarcelIndisponivel } from "../_shared/marcel.ts";
import { montarLote, rodadaDoMinuto } from "./fila.ts";
import { conferirIdSoDestePedido, recusarPromocao } from "../_shared/conferePagamento.ts";
import { avisarEmissaoFalhando, bancoJaAprovou, emitirAprovado, lerConsultaDoCartao, registrarAprovacao, sinalizarPagoSemEntrega } from "../_shared/dinheiroAprovado.ts";
import { reenviarAvisos } from "../_shared/avisarCasa.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

// Janela: 48h cobre com folga o PIX (expira em 1h) e o cartão em dúvida por
// queda de rede. Mais que isso vira varredura de arquivo morto.
const JANELA_HORAS = 48;
// Quantos pedidos se pergunta ao Marcel por rodada (uma rodada por minuto).
const LOTE_MAX = 40;
// Quantos pedidos em dúvida se lê do banco para montar o lote. O pior caso
// real (120 dias até 21/10) foi 27 compras do site em dúvida numa janela de 48h.
const FILA_MAX = 1000;

const log = (step: string, d?: unknown) =>
  console.log(`[MARCEL-RECONCILE] ${step}${d ? ` - ${JSON.stringify(d)}` : ''}`);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  // Autentica por segredo próprio: sem ele, recusa tudo. Nunca fica aberta.
  const esperado = Deno.env.get('MARCEL_RECONCILE_KEY');
  if (!esperado) {
    log('MARCEL_RECONCILE_KEY ausente — recusando por segurança');
    return json({ error: 'nao_configurada' }, 503);
  }
  if (req.headers.get('x-api-key') !== esperado) {
    return json({ error: 'nao_autorizado' }, 401);
  }

  try {
    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const desde = new Date(Date.now() - JANELA_HORAS * 3600_000).toISOString();

    // Inclui 'expired' de propósito: expirar aqui não impede o cliente de ter
    // pago lá. É o caso que mais dói — dinheiro entrou, ingresso não saiu.
    // Só pedidos de eventos que estão NA ROTA DO MARCEL — varrer os do Mercado
    // Pago aqui seria perguntar do produto errado ao fornecedor errado.
    const { data: eventosMarcel } = await admin
      .from('events').select('id').eq('payment_provider', 'marcel');
    const idsMarcel = (eventosMarcel || []).map((e: any) => e.id);
    if (idsMarcel.length === 0) {
      return json({
        ok: true, verificados: 0, pagos: 0, promovidos: 0, indefinidos: 0, falhas: 0,
        na_fila: 0, pendentes: 0, fora_desta_rodada: 0, confirmados: [],
      });
    }

    // ⚠️ ANTES daqui havia um `.not('provider_transaction_id','is',null)`, e ele
    // cegava a varredura justamente no caso mais grave: pedido cuja cobrança foi
    // criada mas cujo id não chegou a ser gravado (queda entre a resposta da API
    // e o UPDATE). O cliente TEM o código na mão e paga; o pedido fica invisível
    // para sempre. É para isso que existe o `/reconcile` por purchaseId — que é o
    // próprio id do pedido — e o `else` lá embaixo já sabia usá-lo, mas nunca era
    // alcançado. Corrigido em 18/08.
    //
    // `sale_origin = 'online'` (OS-245): só a compra do site é cobrada pelo
    // Marcel. Venda da maquininha e do totem, manual e cortesia nunca passaram
    // por ele, e perguntar por elas só ocupava lugar no lote.
    const { data: pedidos, error } = await admin
      .from('orders')
      .select('id, status, provider_transaction_id, payment_method, total_amount, created_at, provider_authorization_code, mp_status_detail, review_status')
      .eq('sale_origin', 'online')
      .in('status', ['pending', 'expired', 'failed'])
      .in('event_id', idsMarcel)
      .gte('created_at', desde)
      // Mais novos primeiro só para a leitura: se um dia a fila passar do teto,
      // quem fica de fora é o mais antigo, nunca a compra de agora. A ordem de
      // conferência quem decide é a `fila.ts`.
      .order('created_at', { ascending: false })
      .limit(FILA_MAX);

    if (error) throw error;
    if ((pedidos?.length ?? 0) >= FILA_MAX) {
      log('Fila no teto de leitura: os pedidos em dúvida mais antigos ficaram fora desta rodada', { teto: FILA_MAX });
    }

    // Em paralelo com a varredura: a gestão fora não atrasa quem espera ingresso, e o Marcel
    // fora não segura o aviso.
    const avisos = reenviarAvisos(admin);

    // Encerrado e já com a bandeira: está na mesa da casa, quem decide é gente. Sem isto ele
    // ficaria 48 h na roda, gravando a mesma recusa na auditoria a cada passagem. Cartão
    // aprovado sai da roda mesmo pendente (é o pedido sem ingresso, que não há como emitir);
    // a casa consertou e tirou a bandeira, ele volta e emite.
    const abertos = (pedidos ?? []).filter((p: any) => p.status === 'pending' || !p.review_status);
    const rodada = rodadaDoMinuto();
    const aprovados = montarLote(abertos.filter((p: any) => bancoJaAprovou(p) && !p.review_status), LOTE_MAX, rodada).lote;
    const fila = montarLote(abertos.filter((p: any) => !bancoJaAprovou(p)), LOTE_MAX, rodada);

    const resumo = {
      verificados: 0, pagos: 0, promovidos: 0, indefinidos: 0, falhas: 0,
      na_fila: fila.naFila, pendentes: fila.pendentes, fora_desta_rodada: fila.foraDestaRodada,
      // Cartões que o nosso registro diz aprovados, quantos deles seguem sem emitir, cartões
      // em dúvida que o Marcel não soube dizer, e avisos à casa que só saíram agora.
      ja_aprovados: aprovados.length, emissao_falhou: 0, cartao_sem_veredito: 0, avisos_reenviados: 0,
    };
    const confirmados: string[] = [];

    /** Está pago: confere o id, emite e, se o pedido não puder virar pago, leva para a casa. */
    const promover = async (p: any, contarFalha: () => void) => {
      const paymentId = String(p.provider_transaction_id ?? p.id);
      log('Pago e não confirmado', { orderId: p.id, situacao: p.status, valor: p.total_amount });

      // OS-265: o id gravado no pedido não pode estar em OUTRO pedido: um pagamento
      // libera um pedido só. O Marcel não devolve de quem é o pagamento nem o valor. Sem
      // id, a consulta foi por purchaseId (o id do pedido): o Marcel já amarrou o pedido.
      if (p.provider_transaction_id) {
        const conferencia = await conferirIdSoDestePedido(admin, p.id, paymentId);
        if (!conferencia.ok) {
          if (conferencia.motivo === 'conferencia_indisponivel') {
            // Não deu para conferir: tenta na próxima rodada.
            contarFalha();
          } else {
            // Análise humana (bandeira + aviso), uma vez só por pedido.
            await recusarPromocao(admin, {
              orderId: p.id, situacao: p.status, valor: p.total_amount,
              source: 'marcel-reconcile', paymentId, recusa: conferencia, bandeira: true,
            });
            resumo.falhas++;
            log('Promoção recusada: id de pagamento também está em outro pedido', { orderId: p.id, ...conferencia.detalhe });
          }
          return;
        }
      }

      const emissao = await emitirAprovado(admin, { orderId: p.id, paymentId, source: 'marcel-reconcile' });

      if (emissao.situacao === 'falhou') {
        contarFalha();
        if (p.status === 'pending') {
          await avisarEmissaoFalhando(admin, { orderId: p.id, valor: p.total_amount, erro: emissao.erro });
        }
        return;
      }

      if (emissao.situacao === 'recusada') {
        // O CLIENTE PAGOU E O PEDIDO ESTÁ ENCERRADO. A RPC se recusa a promover
        // pedido terminal (é a regra certa: ressuscitar venda encerrada seria
        // pior), então ela só audita — e auditoria ninguém lê.
        //
        // Levanto a MESMA bandeira que o webhook do Mercado Pago levanta e aviso a
        // casa: o caso aparece em vermelho no painel do produtor, com o valor,
        // para alguém devolver o dinheiro ou entregar o ingresso. Sem isto o
        // caso morre no log e o cliente descobre na porta do evento.
        await sinalizarPagoSemEntrega(admin, {
          orderId: p.id, paymentId, valor: p.total_amount,
          situacao: emissao.estava ?? p.status, source: 'marcel-reconcile',
        });
        resumo.falhas++;
        log('Promoção recusada — precisa de olho humano', { orderId: p.id, situacao: p.status });
        return;
      }

      resumo.promovidos++;
      confirmados.push(p.id);
    };

    // O nosso registro já diz que o banco aprovou: emite, sem perguntar.
    for (const p of aprovados) {
      try {
        await promover(p, () => { resumo.emissao_falhou++; });
      } catch (e) {
        resumo.emissao_falhou++;
        log('Falha ao emitir cartão aprovado', { orderId: p.id, msg: e instanceof Error ? e.message : String(e) });
      }
    }

    for (const p of fila.lote) {
      resumo.verificados++;
      try {
        // `/checkpix` é a consulta do PIX. Perguntar por ela o destino de uma
        // cobrança de CARTÃO é perguntar do produto errado — e agora entram
        // pedidos de mesa, que também podem ser no crédito. Para qualquer coisa
        // que não seja PIX (ou quando falta o id da transação), o caminho é o
        // `/reconcile` pelo purchaseId, que é o próprio id do pedido.
        const ehPix = p.payment_method === 'pix';
        const resp = (ehPix && p.provider_transaction_id)
          ? await consultarPix(p.provider_transaction_id)
          : await reconciliar(p.id);

        let pago = String(resp?.status ?? '') === PAGO;
        if (p.payment_method === 'card' && p.status === 'pending') {
          // Cartão em dúvida: a consulta dele nem sempre traz `status`.
          const consulta = lerConsultaDoCartao(resp);
          pago = consulta.veredito === 'pago';
          if (pago) await registrarAprovacao(admin, p.id, resp);
          if (consulta.veredito === 'sem_veredito') {
            resumo.cartao_sem_veredito++;
            log('Cartão em dúvida, sem veredito do Marcel', { orderId: p.id, resposta: consulta.detalhe });
          }
        }
        if (!pago) continue;

        resumo.pagos++;
        await promover(p, () => { resumo.indefinidos++; });
      } catch (e) {
        // Uma falha não pode interromper a varredura: o próximo pedido pode ser
        // exatamente o que está esperando confirmação.
        resumo.indefinidos++;
        log('Falha ao verificar', { orderId: p.id, msg: e instanceof Error ? e.message : String(e) });
      }
    }

    resumo.avisos_reenviados = await avisos;
    log('Varredura concluída', resumo);
    return json({ ok: true, ...resumo, confirmados });

  } catch (e) {
    if (e instanceof MarcelIndisponivel) return json({ error: 'pagamento_indisponivel' }, 503);
    log('Erro', { msg: e instanceof Error ? e.message : String(e) });
    return json({ error: 'erro_interno' }, 500);
  }
});
