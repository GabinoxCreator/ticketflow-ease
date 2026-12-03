// marcel-vigia-estornos — descobre contestação e estorno na rota da SafeToPay.
//
// O BURACO QUE ISTO FECHA (achado em 18/08/2026):
//
// No Mercado Pago, quando o cliente contesta a compra, o provedor AVISA: o
// webhook recebe `charged_back` e o pedido muda de estado. Na API do Marcel
// **não existe webhook**: ninguém nos conta nada, nunca.
//
// E a varredura que já existe (`marcel-reconcile`) só olha pedidos `pending`,
// `expired` e `failed`: ela procura dinheiro que entrou e não foi confirmado.
// **Nenhuma rotina olhava pedido PAGO.** Ou seja: uma venda estornada semanas
// depois seguia como paga para sempre, com o ingresso válido na mão do cliente
// e o dinheiro já devolvido a ele.
//
// O QUE ESTA FUNÇÃO FAZ, E O QUE NÃO FAZ:
//   · pergunta à Safe2Pay o estado das vendas online pagas, em rodízio, até
//     conferir todas da janela (OS-471; antes, só os 60 pedidos pagos mais novos);
//   · venda cancelada ou em disputa ('5': o Marcel chama de cancelado, a
//     Safe2Pay de disputa), chargeback ('13'), estorno ('6') e devolução em
//     andamento ('19') marcam o pedido para ANÁLISE;
//   · avisa o Gabriel (sino do painel da gestão + push), um aviso por pedido,
//     menos na 1ª passada pelas vendas antigas, que vira UM resumo.
//   A regra da rodada mora em `vigia.ts`; quem é conferido, nas funções
//   `vigia_estornos_*` do banco (migration 20261202190000).
//
//   ⚠️ NÃO devolve a vaga para a venda, NÃO cancela ingresso, NÃO mexe em
//   estoque nem em `status`. Decisão do Gabriel em 18/08: contestação vai para
//   análise humana. O motivo é bom: a contestação chega dias depois, muitas
//   vezes com a pessoa JÁ TENDO ENTRADO no evento, e devolver a vaga sozinho
//   colocaria à venda um lugar ocupado. Ver `Cofre-Negocios/FestPag/Decisões.md`.
//
// Quem chama: o relógio do banco (`marcel-vigia-estornos-horario`, aos 17 min
// de cada hora, pelo pg_net). O pg_net desiste da resposta em 5 s, mas a função
// segue rodando até o fim; o resultado fica no log.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { consultarPix, reconciliar, MarcelIndisponivel } from "../_shared/marcel.ts";
import { avisarGestao } from "../_shared/avisarGestao.ts";
import { rodada, statusDaResposta, type PedidoDaVez } from "./vigia.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

// Janela de vigilância, em dias desde a compra. O Pix só volta quando a casa
// devolve ou pelo MED do banco (o comprador tem 80 dias para pedir), então 90
// dias cobrem. O cartão tem prazo maior: a contestação vale 120 dias, contados
// do dia do evento quando ele ainda não aconteceu e da última parcela no
// parcelado, com teto de 540 dias da compra. Decisão do Gabriel de 02/12/2026
// ("Sim: 540/90"): cartão até 540 dias, Pix até 90.
const DIAS_PIX = 90;
const DIAS_CARTAO = 540;

// Perguntas à Safe2Pay por rodada: o mesmo teto de antes da OS-471 (uma por
// pedido, 60 por hora). A API do Marcel não documenta limite de chamadas.
// Com ~990 vendas na janela (03/12/2026), cada venda é reconferida a cada 17
// rodadas (17 h). Esse intervalo CRESCE com o tempo, porque a janela do cartão
// junta 540 dias de vendas (perto de 1.750 vendas e ~30 h em um ano e meio); a
// carga por hora não muda.
const LOTE_MAX = 60;

// A rodada para de perguntar em 90 s (as edges têm no mínimo 150 s de relógio;
// cada consulta tem 20 s de limite) e desiste depois de 5 falhas seguidas.
const TEMPO_MAX_MS = 90_000;
const FALHAS_SEGUIDAS_MAX = 5;

const log = (step: string, d?: unknown) =>
  console.log(`[MARCEL-VIGIA] ${step}${d ? ` - ${JSON.stringify(d)}` : ''}`);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    // Mesma trava da `marcel-reconcile`: chave própria, porque quem chama é o
    // relógio do banco, não uma pessoa logada.
    const esperada = Deno.env.get('MARCEL_RECONCILE_KEY');
    if (!esperada) return json({ error: 'nao_configurado' }, 503);
    if (!iguais(req.headers.get('x-api-key') ?? '', esperada)) return json({ error: 'nao_autorizado' }, 401);

    const admin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const resultado = await rodada({
      daVez: async () => {
        const { data, error } = await admin.rpc('vigia_estornos_da_vez', {
          _dias_pix: DIAS_PIX, _dias_cartao: DIAS_CARTAO, _limite: LOTE_MAX,
        });
        if (error) throw error;
        return (data ?? []) as PedidoDaVez[];
      },

      consultar: async (p) => {
        // `/checkpix` para o Pix (pelo número da transação); `/reconcile` pelo
        // purchaseId (= id do pedido) para o cartão, como na `marcel-reconcile`.
        const resp = (p.payment_method === 'pix' && p.provider_transaction_id)
          ? await consultarPix(p.provider_transaction_id)
          : await reconciliar(p.id);
        // Resposta com `error` ou sem `status` NÃO é conferência: lança, e a
        // rodada conta como falha (ver `statusDaResposta`).
        return statusDaResposta(resp);
      },

      reembolsoDaCasa: async (orderId) => {
        const { data, error } = await admin
          .from('reembolsos')
          .select('numero')
          .eq('order_id', orderId)
          .in('status', ['aprovado', 'pago'])
          .limit(1);
        if (error) throw error;
        return data && data.length > 0 ? (data[0].numero ?? 'sem número') : null;
      },

      marcar: async (p, achado, status, primeiraPassada) => {
        // Marca para análise. NÃO mexe no estoque, no ingresso nem no `status`:
        // quem decide é gente. A bandeira é a mesma que o painel do produtor já
        // mostra em vermelho. Só marca pedido ainda pago e ainda sem bandeira.
        const agora = new Date().toISOString();
        const { data, error } = await admin.from('orders')
          .update({
            review_status: 'paid_no_delivery',
            review_flagged_at: agora,
            review_reason: {
              motivo: achado.motivo,
              provider_status: status,
              detected_at: agora,
              order_status: p.status,
              achado: achado.codigo,
              ...(primeiraPassada ? { primeira_passada: true } : {}),
            },
          })
          .eq('id', p.id)
          .eq('status', 'paid')
          .is('review_status', null)
          .select('id');
        if (error) throw error;
        return (data?.length ?? 0) > 0;
      },

      registrar: async (orderId, status, achado, doResumo, daCasa, marcou) => {
        const { error } = await admin.rpc('vigia_estornos_registrar', {
          _order_id: orderId, _status: status, _achado: achado, _do_resumo: doResumo, _da_casa: daCasa, _marcou: marcou,
        });
        if (error) throw error;
      },

      registrarFalha: async (orderId, motivo) => {
        const { error } = await admin.rpc('vigia_estornos_registrar_falha', {
          _order_id: orderId, _motivo: motivo,
        });
        if (error) throw error;
      },

      avisar: (aviso) => avisarGestao(aviso),

      fecharPrimeiraPassada: async () => {
        const { data, error } = await admin.rpc('vigia_estornos_fechar_primeira_passada', {
          _dias_pix: DIAS_PIX, _dias_cartao: DIAS_CARTAO,
        });
        if (error) throw error;
        return data ?? { fechou: false };
      },

      reabrirResumo: async () => {
        const { error } = await admin.from('vigia_estornos_estado')
          .update({ resumo_enviado_em: null })
          .eq('id', 1);
        if (error) throw error;
      },

      agora: () => Date.now(),
      log,
    }, { tempoMaxMs: TEMPO_MAX_MS, falhasSeguidasMax: FALHAS_SEGUIDAS_MAX });

    log('Varredura concluída', resultado);
    return json({ ok: true, ...resultado });

  } catch (e) {
    if (e instanceof MarcelIndisponivel) return json({ error: 'pagamento_indisponivel' }, 503);
    log('Erro', { msg: e instanceof Error ? e.message : String(e) });
    return json({ error: 'erro_interno' }, 500);
  }
});
