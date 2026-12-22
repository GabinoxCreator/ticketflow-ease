// Convite de convidados: o lado da CASA (OS-540, Rio Bossa Nossa, 21/12/2026).
//
// Etapa 1: só admin da FestPag (conferido no servidor, nunca no navegador). O dono do
// evento entra na etapa 2, com o painel.
//
// Ações (sempre POST com JSON; resposta `{ ok, code?, ... }`):
//
//   • `enviar` · `{ acao:"enviar", lista_id, convidado_ids?, limite? }`
//     Manda o convite por e-mail a quem da lista ainda não recebeu. Um por vez: a função
//     do banco `convite_proximo_envio` MARCA o convidado antes de mandar (duas chamadas
//     nunca mandam o mesmo e-mail em dobro) e abre a linha em `convite_envios`; aqui o
//     e-mail sai e a linha vira `enviado` (com o id do Resend) ou `falhou` (com o erro).
//     Devolve `{ enviados, falharam, faltam }`. O painel chama de novo até `faltam` zerar;
//     parou no meio, continua de onde parou. `convidado_ids` restringe a alguns nomes
//     (o teste sai primeiro para a equipe). Quem falhou não entra de novo sozinho: é
//     reenvio, para uma lista com endereço errado não ficar em laço.
//
//   • `enviar` com `reenvio:true` · `{ acao:"enviar", reenvio:true, convidado_ids:[id] }`
//     Reenvio para UM convidado, linha nova em `convite_envios`, no máximo um e-mail a
//     cada 10 minutos por convidado. Quem já confirmou recebe de novo o ingresso (com o
//     QR Code); quem não confirmou, o convite.
//
//   • `apagar_facial` · `{ acao:"apagar_facial", convidado_id }`
//     O pedido da pessoa para apagar a facial (é o que o texto do aceite promete): tira a
//     foto do cofre, zera a assinatura e carimba `apagada_em`. O aceite antigo fica
//     registrado. A pessoa segue entrando pelo QR Code.
//
// O registro dos e-mails é `convite_envios`, NUNCA `order_email_notifications`.
// Log sem dado pessoal: só ids e contagens.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { enviarConvite, enviarIngresso, type Visao } from "../_shared/conviteCorreio.ts";

const BUCKET = "facial-photos";
// Uma chamada não passa disto: o tempo máximo de uma edge no plano não foi conferido,
// então o envio é fatiado em chamadas curtas.
const LIMITE_PADRAO = 20;
const LIMITE_MAXIMO = 50;
const TEMPO_MAXIMO_MS = 25_000;
// Folga entre um e-mail e o outro, para caber no ritmo do Resend [limite da conta NÃO CONFERIDO].
const PAUSA_MS = 600;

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
    console.log(JSON.stringify({ scope: "convite_admin", event, data: data ?? null }));
  } catch {
    console.log(`[convite_admin] ${event}`);
  }
};

const UUID_OK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ver(admin: any, token: string): Promise<Visao | null> {
  const { data, error } = await admin.rpc("convite_ver", { _token: token, _tocar: false });
  if (error) throw new Error("convite_ver:" + (error.message ?? "erro"));
  const v = data as Visao | { ok: false } | null;
  return v && v.ok ? v : null;
}

async function auditar(admin: any, actorId: string, action: string, targetType: string, targetId: string | null, metadata: unknown) {
  try {
    await admin.from("audit_logs").insert({
      actor_id: actorId, action, target_type: targetType, target_id: targetId, metadata,
    });
  } catch (_) { /* falha do log nunca derruba a ação */ }
}

/** Marca como falho um envio que foi reservado e não pôde ser montado. */
async function falhar(admin: any, envioId: string | null | undefined, erro: string) {
  if (!envioId) return;
  try {
    await admin.from("convite_envios").update({ situacao: "falhou", erro }).eq("id", envioId).eq("situacao", "enviando");
  } catch (_) { /* nada a fazer */ }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, code: "erro" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ ok: false, code: "sem_sessao" }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    const { data: userData, error: userErr } = await admin.auth.getUser(authHeader.slice(7));
    if (userErr || !userData?.user) return json({ ok: false, code: "sem_sessao" }, 401);
    const adminId = userData.user.id;

    const { data: ehAdmin, error: roleErr } = await admin.rpc("has_role", { _user_id: adminId, _role: "admin" });
    if (roleErr || !ehAdmin) {
      log("recusado_nao_admin", { user_id: adminId });
      return json({ ok: false, code: "so_a_casa" }, 403);
    }

    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    const acao = body?.acao;

    // -------------------------------------------------------------- apagar_facial
    if (acao === "apagar_facial") {
      const convidadoId = typeof body?.convidado_id === "string" ? body.convidado_id : "";
      if (!UUID_OK.test(convidadoId)) return json({ ok: false, code: "convidado_invalido" });

      const { data: f, error: fErr } = await admin
        .from("convite_faciais")
        .select("convidado_id, foto_path, apagada_em")
        .eq("convidado_id", convidadoId)
        .maybeSingle();
      if (fErr) throw new Error("facial_nao_lida:" + (fErr.message ?? "erro"));
      if (!f) return json({ ok: false, code: "sem_facial" });

      // A foto primeiro: se o cofre não apagar, nada é carimbado como apagado.
      if (f.foto_path) {
        const { error: rmErr } = await admin.storage.from(BUCKET).remove([f.foto_path]);
        if (rmErr) {
          log("facial_nao_apagada_no_cofre", { convidado_id: convidadoId });
          return json({ ok: false, code: "erro" }, 500);
        }
      }
      const agora = new Date().toISOString();
      const { error: upErr } = await admin.from("convite_faciais")
        .update({
          foto_path: null, modelo: null, assinatura: null, preparada_em: null,
          apagada_em: f.apagada_em ?? agora, apagada_por: adminId, atualizado_em: agora,
        })
        .eq("convidado_id", convidadoId);
      if (upErr) throw new Error("facial_nao_carimbada:" + (upErr.message ?? "erro"));

      await auditar(admin, adminId, "convite_facial_apagada", "convite_convidado", convidadoId, { tinha_foto: Boolean(f.foto_path) });
      log("facial_apagada", { convidado_id: convidadoId });
      return json({ ok: true, facial: { cadastrada: false } });
    }

    if (acao !== "enviar") return json({ ok: false, code: "acao_invalida" }, 400);

    const ids = Array.isArray(body?.convidado_ids)
      ? [...new Set((body!.convidado_ids as unknown[]).filter((x): x is string => typeof x === "string" && UUID_OK.test(x)))]
      : null;
    if (Array.isArray(body?.convidado_ids) && (!ids || ids.length === 0)) {
      return json({ ok: false, code: "convidado_invalido" });
    }

    // ------------------------------------------------------------------- reenvio
    if (body?.reenvio === true) {
      if (!ids || ids.length !== 1) return json({ ok: false, code: "reenvio_um_por_vez" });
      const { data, error } = await admin.rpc("convite_reservar_reenvio", { _convidado_id: ids[0], _por: adminId });
      if (error) throw new Error("convite_reservar_reenvio:" + (error.message ?? "erro"));
      const r = (data ?? {}) as { ok?: boolean; code?: string; envio_id?: string; convidado?: { id: string; token: string; situacao: string } };
      if (!r.ok || !r.convidado) return json({ ok: false, code: r.code || "erro" });

      const v = await ver(admin, r.convidado.token);
      if (!v) {
        await falhar(admin, r.envio_id, "convidado_nao_lido");
        return json({ ok: false, code: "erro" }, 500);
      }
      // Confirmou e o ingresso foi cancelado depois: não sai e-mail nenhum (nem o ingresso,
      // que não existe mais, nem o convite, que o link não aceita de novo).
      if (v.convidado.situacao === "cancelado") {
        await falhar(admin, r.envio_id, "convidado_cancelado");
        log("reenvio_recusado_cancelado", { convidado_id: r.convidado.id });
        return json({ ok: false, code: "convidado_cancelado" });
      }
      const oQue = v.convidado.situacao === "confirmado" ? "ingresso" : "convite";
      const saiu = oQue === "ingresso"
        ? await enviarIngresso(admin, r.envio_id ?? null, v)
        : await enviarConvite(admin, r.envio_id ?? null, v);
      await auditar(admin, adminId, "convite_reenviado", "convite_convidado", r.convidado.id, { o_que: oQue, saiu });
      log("reenvio", { convidado_id: r.convidado.id, o_que: oQue, saiu });
      return json({ ok: true, reenvio: true, o_que: oQue, enviados: saiu ? 1 : 0, falharam: saiu ? 0 : 1 });
    }

    // -------------------------------------------------------------------- enviar
    const listaId = typeof body?.lista_id === "string" ? body.lista_id : "";
    if (!UUID_OK.test(listaId)) return json({ ok: false, code: "lista_invalida" });
    const pedido = Number(body?.limite);
    const limite = Number.isFinite(pedido) && pedido >= 1 ? Math.min(Math.floor(pedido), LIMITE_MAXIMO) : LIMITE_PADRAO;

    const inicio = Date.now();
    let enviados = 0;
    let falharam = 0;
    let faltam = 0;

    for (let i = 0; i < limite; i++) {
      if (Date.now() - inicio > TEMPO_MAXIMO_MS) break;

      const { data, error } = await admin.rpc("convite_proximo_envio", { _lista_id: listaId, _ids: ids, _por: adminId });
      if (error) throw new Error("convite_proximo_envio:" + (error.message ?? "erro"));
      const r = (data ?? {}) as {
        ok?: boolean; code?: string; faltam?: number; envio_id?: string | null;
        convidado?: { id: string; token: string } | null;
      };
      if (!r.ok) {
        // Lista que não existe ou campanha fechada: nada foi marcado.
        if (enviados + falharam === 0) return json({ ok: false, code: r.code || "erro" });
        break;
      }
      faltam = Number(r.faltam ?? 0);
      if (!r.convidado) break;

      let saiu = false;
      try {
        const v = await ver(admin, r.convidado.token);
        if (v) saiu = await enviarConvite(admin, r.envio_id ?? null, v);
        else await falhar(admin, r.envio_id, "convidado_nao_lido");
      } catch (e) {
        await falhar(admin, r.envio_id, String((e as Error)?.message ?? e).slice(0, 300));
      }
      if (saiu) enviados++; else falharam++;

      if (faltam <= 0) break;
      await pausa(PAUSA_MS);
    }

    await auditar(admin, adminId, "convite_enviado", "convite_lista", listaId, { enviados, falharam, faltam });
    log("enviar", { lista_id: listaId, enviados, falharam, faltam });
    return json({ ok: true, enviados, falharam, faltam });
  } catch (e) {
    log("erro", { erro: String((e as Error)?.message ?? e).slice(0, 300) });
    return json({ ok: false, code: "erro" }, 500);
  }
});
