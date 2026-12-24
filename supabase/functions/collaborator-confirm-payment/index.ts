// redeploy 2026-07-07 — force redeploy
// redeploy 2026-07-03c — força redeploy p/ carregar helper c/ resend@6.17.0 (QR no e-mail via contentId)
// Uses built-in Deno.serve (std/http import removed to avoid bundler fetch timeouts).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { validateCollaboratorSession, sessionErrorResponse } from "../_shared/collaboratorSession.ts";
import { sendOrderConfirmationEmailSafe } from "../_shared/orderConfirmationEmail.ts";
import { nomeComSetor } from "../_shared/loteAberto.ts";
import { avisarCasa } from "../_shared/avisarCasa.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Mesmo system actor usado pelo wrapper _shared/applyOrderApproved.ts
const SYSTEM_ACTOR = '95628c4a-8040-44ed-83c5-d6a5b8793926';
// 'pix' liberado pro totem de ingresso (m-SiTef). Cartão e PIX gravam pos_* (PASSO 4;
// o PIX passou a gravar na OS-381, 05/11/2026).
const VALID_METHODS = ['card_credit', 'card_debit', 'cash', 'pix'];
// Placeholder de balcão (mesmo valor do collaborator-reserve-order). Pedido sem
// e-mail real fica com este endereço — NÃO deve receber e-mail de confirmação.
const BALCAO_CUSTOMER_EMAIL = 'balcao@smartpos.local';

// Por que uma confirmação atrasada foi para a casa decidir (o `motivo` da função
// `confirmar_porta_atrasado`), em língua de gente, para o aviso.
const PORQUE_FOI_PARA_ANALISE: Record<string, string> = {
  sem_vaga: 'o aviso da maquininha chegou depois do vencimento e não há mais lugar no lote',
  pedido_cancelado: 'o pedido já estava cancelado',
  pedido_recusado: 'o pedido já estava recusado',
  erro_ao_emitir: 'o aviso da maquininha chegou depois do vencimento e a emissão dá erro',
};

type IssuedTicket = { ticket_code: string; qr_payload: string; event_name: string | null; lot_name: string | null };

// ADITIVO: lê os ingressos JÁ emitidos da order para devolver ao totem.
// NÃO cria ticket — eles nascem em collaborator-reserve-order ('pending') e são
// promovidos a 'valid' pela RPC apply_order_approved. Aqui apenas consultamos, então
// reconfirmar o mesmo order_id nunca duplica. qr_payload = ticket_code CRU, idêntico
// ao que collaborator-validate-ticket lê na portaria — não reformatar.
// NUNCA lança: a verdade financeira (pedido pago) não pode depender desta leitura.
// Qualquer erro (select/rede) → loga e devolve []; a confirmação segue ok:true.
async function loadIssuedTickets(supabase: any, orderId: string, eventId: string): Promise<IssuedTicket[]> {
  try {
    // SEM embed: tickets e nome do lote vêm em queries separadas. O embed
    // event_lots(name) podia falhar e zerar a leitura; desacoplar garante que o
    // caso normal não falhe. qr_payload = ticket_code CRU (o que a portaria lê).
    const [evRes, tixRes] = await Promise.all([
      supabase.from('events').select('title').eq('id', eventId).maybeSingle(),
      supabase
        .from('tickets')
        .select('ticket_code, lot_id')
        .eq('order_id', orderId)
        .eq('status', 'valid')
        .order('ticket_code', { ascending: true }),
    ]);
    if (evRes?.error) console.error('[CONFIRM] loadIssuedTickets events error:', evRes.error);
    if (tixRes?.error) console.error('[CONFIRM] loadIssuedTickets tickets error:', tixRes.error);

    const eventName = evRes?.data?.title ?? null;
    const tix = (tixRes?.data || []) as Array<{ ticket_code: string; lot_id: string | null }>;

    // Nomes dos lotes em uma query só (lot_id → name).
    const lotIds = Array.from(new Set(tix.map((t) => t.lot_id).filter(Boolean))) as string[];
    const lotNameById = new Map<string, string>();
    if (lotIds.length > 0) {
      const lotsRes = await supabase.from('event_lots').select('id, name, sector_name').in('id', lotIds);
      if (lotsRes?.error) console.error('[CONFIRM] loadIssuedTickets lots error:', lotsRes.error);
      // Setor na frente ("Premium · 1º lote", OS-228): o ingresso impresso tem que dizer o setor.
      for (const l of (lotsRes?.data || []) as Array<{ id: string; name: string | null; sector_name: string | null }>) {
        if (l.name != null) lotNameById.set(l.id, nomeComSetor({ name: l.name, sector_name: l.sector_name }));
      }
    }

    return tix.map((t) => ({
      ticket_code: t.ticket_code,
      qr_payload: t.ticket_code,
      event_name: eventName,
      lot_name: t.lot_id ? lotNameById.get(t.lot_id) ?? null : null,
    }));
  } catch (e) {
    console.error('[CONFIRM] loadIssuedTickets threw (ignorado, retorna []):', e);
    return [];
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {
    const { collaborator_id, session_token, order_id, payment_method, pos } = await req.json();

    if (!collaborator_id || !order_id) {
      return json({ error: 'Parâmetros obrigatórios ausentes' }, 400);
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // PASSO 1 — sessão
    const sv = await validateCollaboratorSession(supabase, collaborator_id, session_token);
    if (!sv.valid) return sessionErrorResponse(sv, corsHeaders);

    // Carrega a order
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, status, sale_origin, event_id, customer_email, total_amount')
      .eq('id', order_id)
      .maybeSingle();
    if (orderErr) {
      console.error('[CONFIRM] order load error:', orderErr);
      return json({ error: 'Erro ao carregar pedido' }, 500);
    }
    if (!order) return json({ error: 'Order não encontrada' }, 404);

    // Autorização: vínculo colaborador↔evento da própria order
    const { data: access } = await supabase
      .from('collaborator_events')
      .select('id')
      .eq('collaborator_id', collaborator_id)
      .eq('event_id', order.event_id)
      .maybeSingle();
    if (!access) return json({ error: 'Sem acesso a esta order' }, 403);

    // Só confirma vendas da maquininha
    if (order.sale_origin !== 'smartpos') {
      return json({ error: 'Order não é de venda via maquininha' }, 400);
    }

    // PASSO 2 — idempotência / estado
    if (order.status === 'paid') {
      const tickets = await loadIssuedTickets(supabase, order_id, order.event_id);
      return json({ ok: true, order_id, status: 'paid', first_transition: false, tickets }, 200);
    }

    // PASSO 3 — validar entrada
    if (!VALID_METHODS.includes(payment_method)) {
      return json({ error: 'payment_method inválido' }, 400);
    }

    // PAGO: registra, devolve os ingressos emitidos e manda o e-mail. É o mesmo final para
    // a confirmação no prazo e para a atrasada.
    const responderPago = async (firstTransition: boolean, atrasada = false) => {
      // PASSO 6 — audit de sucesso (sem e-mail)
      await supabase.from('audit_logs').insert({
        actor_id: SYSTEM_ACTOR,
        action: 'collaborator_confirm_payment_success',
        target_type: 'order',
        target_id: order_id,
        metadata: { collaborator_id, payment_method, first_transition: firstTransition, ...(atrasada ? { atrasada } : {}) },
      });

      // ADITIVO — devolve os ingressos emitidos (não altera os campos já existentes).
      const tickets = await loadIssuedTickets(supabase, order_id, order.event_id);

      // PASSO 7 — e-mail de confirmação com ingresso/QR (ADITIVO, best-effort).
      // Só na transição REAL (o early-return idempotente de pedido já pago não chega
      // aqui) e só p/ e-mail REAL (não o placeholder de balcão). O helper é idempotente
      // (unique order_id+kind) e nunca lança; o try/catch garante que o e-mail NUNCA
      // afete a resposta/impressão do totem (o pagamento já está confirmado).
      if (firstTransition && order.customer_email && order.customer_email !== BALCAO_CUSTOMER_EMAIL) {
        try {
          await sendOrderConfirmationEmailSafe(supabase, { orderId: order_id, source: 'smartpos' });
        } catch (mailErr) {
          console.error('[CONFIRM] email dispatch failed (ignorado):', mailErr);
        }
      }

      return json({ ok: true, order_id, status: 'paid', first_transition: firstTransition, tickets }, 200);
    };

    // CHEGOU ATRASADA (OS-551): o aparelho cobrou, ficou sem internet e o pedido (30 min)
    // venceu antes do aviso. Antes a edge recusava aqui, SEM guardar o NSU: cliente cobrado,
    // lugar de volta à venda e a única prova da cobrança na memória do aparelho, que insistia
    // para sempre. Agora quem resolve é `confirmar_porta_atrasado`, numa transação só: guarda
    // o comprovante, emite se ainda há lugar no lote e, se não há, deixa com a casa.
    //
    // ⚠️ CONTRATO COM O APARELHO (maquininha e totem de ingresso; a OS-552 usa):
    //   · emitiu:        200, o MESMO corpo da confirmação no prazo;
    //   · foi para a casa: 409 + `errorCode: 'pago_em_analise'` + `motivo`. O comprovante
    //     está guardado. NUNCA 2xx: 2xx sem `errorCode` é venda concluída para o aparelho,
    //     que imprimiria o nada. Repetir é seguro: não grava nem avisa de novo, e emite
    //     sozinho se a casa abrir lugar e tirar a bandeira do pedido;
    //   · passageiro:    500 ou 503, o aparelho repete. O comprovante é guardado sempre que o
    //     banco responde, mas daqui não se promete: o aparelho só larga a cópia dele depois de
    //     um 200 ou do 409 de cima;
    //   · dinheiro já devolvido (pedido `refunded` ou `charged_back`): 409 de sempre, sem
    //     `errorCode`. É por isso que a devolução muda o ESTADO do pedido: quem só tirasse a
    //     bandeira faria a próxima repetição do aparelho emitir um ingresso de graça.
    const confirmarAtrasada = async () => {
      const { data, error } = await supabase.rpc('confirmar_porta_atrasado', {
        _order_id: order_id,
        _payment_method: payment_method,
        _pos: pos ?? {},
        _collaborator_id: collaborator_id,
      });
      if (error) {
        console.error('[CONFIRM] confirmar_porta_atrasado error:', error);
        return json({ error: 'Erro ao confirmar pagamento' }, 500);
      }
      const r = (data ?? {}) as { resultado?: string; situacao?: string; motivo?: string; sinalizou_agora?: boolean; erro?: string };
      console.log('[CONFIRM] confirmação atrasada', JSON.stringify({ order_id, ...r }));

      if (r.resultado === 'emitido') return await responderPago(true, true);
      if (r.resultado === 'ja_pago') {
        const tickets = await loadIssuedTickets(supabase, order_id, order.event_id);
        return json({ ok: true, order_id, status: 'paid', first_transition: false, tickets }, 200);
      }
      if (r.resultado === 'em_analise') {
        if (r.sinalizou_agora) {
          const valor = Number(order.total_amount ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
          const nsu = pos?.nsu ?? pos?.nsu_host ?? pos?.authorization_code;
          const prova = payment_method === 'cash' ? 'Pago em dinheiro' : nsu ? `NSU ${nsu}` : 'O aparelho não mandou o NSU';
          await avisarCasa(supabase, order_id, {
            titulo: `Maquininha: pago e sem ingresso (${valor})`,
            mensagem: `A venda foi cobrada na porta e o ingresso não saiu: `
              + `${PORQUE_FOI_PARA_ANALISE[r.motivo ?? ''] ?? 'o aviso da maquininha chegou depois do vencimento'}.`
              + ` Decidir: entregar o ingresso ou devolver o dinheiro. ${prova}. Pedido ${order_id}.`,
          });
        }
        return json({
          ok: false,
          error: 'Order não está mais reservada',
          errorCode: 'pago_em_analise',
          em_analise: true,
          motivo: r.motivo,
          order_id,
          status: r.situacao,
        }, 409);
      }
      if (r.resultado === 'encerrado') {
        return json({ error: 'Order não está mais reservada', status: r.situacao }, 409);
      }
      // 'falhou' (a emissão deu erro), 'tente_de_novo' e 'pendente' (o pedido está mudando de
      // estado neste instante): o comprovante não se perde e o aparelho repete em segundos.
      if (r.resultado === 'falhou') {
        await supabase.from('audit_logs').insert({
          actor_id: SYSTEM_ACTOR,
          action: 'apply_order_approved_failed',
          target_type: 'order',
          target_id: order_id,
          metadata: { source: 'collaborator_confirm_late', collaborator_id, error: r.erro ?? null },
        });
        return json({ error: 'Erro ao confirmar pagamento' }, 500);
      }
      return json({ error: 'Erro ao confirmar pagamento' }, 503);
    };

    if (order.status !== 'pending') return await confirmarAtrasada();

    const isCard = payment_method.startsWith('card_');
    if (isCard) {
      const hasIds = pos && (pos.nsu || pos.authorization_code);
      if (!hasIds) {
        // Cartão sem NSU/autorização é anômalo, mas não fatal — só registra.
        await supabase.from('audit_logs').insert({
          actor_id: SYSTEM_ACTOR,
          action: 'collaborator_confirm_payment_card_no_nsu',
          target_type: 'order',
          target_id: order_id,
          metadata: { collaborator_id, payment_method, pos: pos ?? null },
        });
      }
    }

    // PASSO 4 — grava dados do POS ANTES da RPC (guard status='pending')
    const updateObj: Record<string, unknown> = { payment_method };
    // OS-381 (05/11/2026): o PIX também grava o código da transação. O PIX do SiTef
    // devolve NSU SiTef e NSU do Host (campos 133 e 134; no totem, todos os PIX pagos
    // trazem os dois) e a maquininha já mandava no `pos`, mas aqui só cartão gravava:
    // as vendas PIX ficavam sem nada para achar no extrato. Dado de transação não se
    // descarta. A bandeira continua só no cartão (no PIX não há bandeira de cartão).
    // O formato do `pos` não mudou: maquininha antiga e totem de ingresso seguem iguais.
    const isPix = payment_method === 'pix';
    if (isPix && !(pos && (pos.nsu || pos.nsu_host || pos.authorization_code))) {
      // PIX sem código é anômalo (o SiTef sempre devolve), mas não fatal: só registra.
      await supabase.from('audit_logs').insert({
        actor_id: SYSTEM_ACTOR,
        action: 'collaborator_confirm_payment_pix_no_nsu',
        target_type: 'order',
        target_id: order_id,
        metadata: { collaborator_id, payment_method, pos: pos ?? null },
      });
    }
    if ((isCard || isPix) && pos) {
      if (pos.nsu != null) updateObj.pos_nsu = pos.nsu;
      if (pos.nsu_host != null) updateObj.pos_nsu_host = pos.nsu_host;
      if (pos.authorization_code != null) updateObj.pos_authorization_code = pos.authorization_code;
      if (isCard && pos.card_brand != null) updateObj.pos_card_brand = pos.card_brand;
      if (pos.terminal_id != null) updateObj.pos_terminal_id = pos.terminal_id;
    }
    const { data: updated, error: updErr } = await supabase
      .from('orders')
      .update(updateObj)
      .eq('id', order_id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (updErr) {
      console.error('[CONFIRM] order update error:', updErr);
      return json({ error: 'Erro ao gravar dados do pagamento' }, 500);
    }
    if (!updated) {
      // Estado mudou entre a leitura e o update (ex.: cron expirou): é uma atrasada também.
      return await confirmarAtrasada();
    }

    // PASSO 5 — confirma via RPC (sem wrapper p/ não disparar e-mail)
    const { data: rpcData, error: rpcErr } = await supabase
      .rpc('apply_order_approved', { _order_id: order_id, _mp_payment_id: null });

    if (rpcErr) {
      try {
        await supabase.from('audit_logs').insert({
          actor_id: SYSTEM_ACTOR,
          action: 'apply_order_approved_failed',
          target_type: 'order',
          target_id: order_id,
          metadata: { source: 'collaborator_confirm_payment', collaborator_id, error: rpcErr.message ?? String(rpcErr) },
        });
      } catch (_) { /* swallow */ }
      console.error('[CONFIRM] apply_order_approved error:', rpcErr);
      return json({ error: 'Erro ao confirmar pagamento' }, 500);
    }

    const result = (rpcData ?? {}) as { first_transition?: boolean; mismatch?: boolean; reason?: string; order_status?: string };
    if (result.mismatch === true) {
      await supabase.from('audit_logs').insert({
        actor_id: SYSTEM_ACTOR,
        action: 'collaborator_confirm_payment_mismatch',
        target_type: 'order',
        target_id: order_id,
        metadata: { collaborator_id, payment_method, reason: result.reason ?? null, order_status: result.order_status ?? null },
      });
      return json({ error: result.reason || 'Falha ao confirmar (mismatch)', status: result.order_status ?? null }, 500);
    }

    return await responderPago(!!result.first_transition);
  } catch (error) {
    console.error('[CONFIRM] error:', error);
    return json({ error: 'Erro interno' }, 500);
  }
});
