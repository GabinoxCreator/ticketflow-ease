// OS-498 · Reenviar o e-mail do ingresso de um pedido que JÁ EXISTE (só admin da casa).
//
// Por que existe: em 09/12 dois convidados de cortesia do Fogo & Fumaça disseram que o
// e-mail não chegou, e a casa não tinha como reenviar sem criar outro pedido.
//
// O que faz: manda de novo o mesmo e-mail da confirmação (mesmo texto, mesmo QR), para o
// e-mail do pedido ou, se a casa digitar, para outro e-mail SÓ neste envio (decisão do
// Gabriel, 10/12/2026: "Pode corrigir só o destino"). Não cria pedido, não mexe em
// ingresso, não muda o e-mail do pedido.
//
// Rastro: uma linha nova em `order_email_notifications` (kind `reenvio:<uuid>`, source
// `admin_resend`, recipient_email, resend_email_id) e uma em `audit_logs` (quem reenviou).
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import {
  ORDER_EMAIL_RESEND_PREFIX,
  sendOrderConfirmationEmailSafe,
} from "../_shared/orderConfirmationEmail.ts";
import { maskEmail } from "../_shared/pii.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    status,
  });

const log = (event: string, data?: unknown) => {
  try {
    console.log(JSON.stringify({ scope: "admin_resend_order_email", event, data: data ?? null }));
  } catch {
    console.log(`[admin_resend_order_email] ${event}`);
  }
};

// Formato de e-mail possível: algo@dominio.final, final com 2 ou mais caracteres
// (a mesma régua do vigia do e-mail, OS-476).
const FORMATO_EMAIL = /^[^@\s]+@([a-z0-9-]+\.)+[a-z0-9-]{2,}$/i;
// Dois cliques seguidos não mandam dois e-mails.
const INTERVALO_MINIMO_MS = 60_000;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ ok: false, error: "unauthorized" }, 401);
    const token = authHeader.slice(7);

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData?.user) return json({ ok: false, error: "unauthorized" }, 401);
    const userId = userData.user.id;

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    // Só admin da casa (checado no servidor, nunca no navegador).
    const { data: isAdmin, error: roleErr } = await admin.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (roleErr || !isAdmin) {
      log("forbidden_not_admin", { userId });
      return json({ ok: false, error: "forbidden", code: "not_admin" }, 403);
    }

    const body = await req.json().catch(() => null) as { order_id?: unknown; email?: unknown } | null;
    const orderId = typeof body?.order_id === "string" ? body.order_id : "";
    if (!/^[0-9a-f-]{36}$/i.test(orderId)) return json({ ok: false, error: "order_id_invalid", code: "order_id_invalid" });
    let para: string | undefined;
    if (body?.email !== undefined && body?.email !== null && body?.email !== "") {
      if (typeof body.email !== "string" || !FORMATO_EMAIL.test(body.email.trim())) {
        return json({ ok: false, error: "email_invalid", code: "email_invalid" });
      }
      para = body.email.trim().toLowerCase();
    }

    const { data: order, error: orderErr } = await admin
      .from("orders")
      .select("id, status, customer_email")
      .eq("id", orderId)
      .maybeSingle();
    if (orderErr || !order) return json({ ok: false, error: "order_not_found", code: "order_not_found" });
    if (order.status !== "paid") return json({ ok: false, error: "order_not_paid", code: "order_not_paid" });

    // Trava do clique duplo: reenvio deste pedido há menos de 1 minuto.
    const desde = new Date(Date.now() - INTERVALO_MINIMO_MS).toISOString();
    const { data: recente } = await admin
      .from("order_email_notifications")
      .select("id")
      .eq("order_id", orderId)
      .like("kind", `${ORDER_EMAIL_RESEND_PREFIX}%`)
      .gte("created_at", desde)
      .limit(1);
    if (recente && recente.length > 0) return json({ ok: false, error: "too_soon", code: "too_soon" });

    // Fora do e-mail: ingresso cancelado e ingresso que foi (ou está indo) para outra
    // pessoa por transferência (acompanhante da cortesia, OS-364). Esse é dela, não de
    // quem recebe este reenvio. O status da transferência é em português (trava
    // `ticket_transfers_status_chk`: pendente, aceita, cancelada, expirada): 'aceita'
    // trocou o código e o dono; 'pendente' ainda no prazo está indo para o outro.
    // Cancelada ou expirada voltou para o dono e vai no e-mail.
    const { data: tickets } = await admin.from("tickets").select("id, status").eq("order_id", orderId);
    const ids = (tickets ?? []).map((t: { id: string }) => t.id);
    let transferidos: string[] = [];
    if (ids.length > 0) {
      const { data: tr } = await admin
        .from("ticket_transfers")
        .select("ticket_id, status")
        .in("ticket_id", ids)
        .or(`status.eq.aceita,and(status.eq.pendente,expires_at.gt.${new Date().toISOString()})`);
      transferidos = (tr ?? []).map((t: { ticket_id: string }) => t.ticket_id);
    }
    const cancelados = (tickets ?? [])
      .filter((t: { status: string }) => t.status === "cancelled")
      .map((t: { id: string }) => t.id);
    const deFora = [...new Set([...cancelados, ...transferidos])];
    if (ids.length > 0 && deFora.length >= ids.length) {
      return json({ ok: false, error: "no_tickets_to_send", code: "no_tickets_to_send" });
    }

    const kind = `${ORDER_EMAIL_RESEND_PREFIX}${crypto.randomUUID()}`;
    const r = await sendOrderConfirmationEmailSafe(admin, {
      orderId,
      source: "admin_resend",
      kind,
      para,
      deFora,
    });

    const destino = para ?? order.customer_email;
    await admin.from("audit_logs").insert({
      actor_id: userId,
      action: "order_email_resent",
      target_type: "order",
      target_id: orderId,
      metadata: {
        ordem: "OS-498",
        kind,
        para: destino,
        destino_trocado: Boolean(para && para !== (order.customer_email ?? "").toLowerCase()),
        ok: r.ok === true,
        resend_email_id: r.ok ? r.messageId ?? null : null,
        motivo: r.ok ? null : ("reason" in r ? r.reason : r.error),
      },
    }).then(({ error }: { error: { message: string } | null }) => {
      if (error) console.warn("[admin_resend_order_email] audit:", error.message);
    });

    log(r.ok ? "resent" : "resend_failed", { order_id: orderId, to: maskEmail(destino ?? ""), kind });
    if (!r.ok) {
      const code = "reason" in r ? r.reason : (r.code ?? "send_failed");
      return json({ ok: false, error: code, code });
    }
    return json({ ok: true, para: destino });
  } catch (err) {
    log("unhandled", { error: String((err as Error)?.message ?? err).slice(0, 300) });
    return json({ ok: false, error: "unhandled", code: "unhandled" }, 500);
  }
});
