// facial-apagar-minha (OS-482, 03/12/2026): "Apagar a minha facial" na Minha Conta,
// SEM excluir a conta.
//
// Decisões do Gabriel: 02/12/2026, a conta e os ingressos ficam e a entrada passa a
// ser pelo QR do ingresso; a cópia na portaria do parceiro de reconhecimento sai
// por pedido ao suporte (a janela da tela avisa). 03/12/2026, "Não apagar na
// carteira pelo perfil": esta edge NÃO chama a carteira FaceCashless (o site não
// confere de quem é o CPF do perfil, e apagar na carteira pelo CPF deixaria uma
// conta apagar a facial da carteira de outra pessoa, repetidas vezes). Na carteira,
// a facial se apaga pelo app dela. A exclusão da CONTA (delete-my-account, OS-422)
// segue como foi decidida lá.
//
// Só o PRÓPRIO usuário logado apaga a própria facial: o alvo é o id do token,
// nunca o body. Todos os passos podem ser repetidos sem estrago (o botão pode ser
// apertado de novo depois de uma falha no meio), por isso não há "já não tem
// facial, nada a fazer": cada chamada passa por todos.
//
// Ordem (o que fica para trás numa falha no meio é sempre o lado seguro):
//   1) os campos `facial_*` do perfil. Sem `facial_consent_at`, a portaria
//      (catraca-consulta, checkin_rostos_*) já não reconhece a pessoa, e o gatilho
//      `facial_descriptor_segue_a_foto` leva a assinatura junto;
//   2) a assinatura da portaria (`facial_descriptors`) e as falhas de preparo, de
//      novo e à mão, para não depender só do gatilho;
//   3) a foto do cofre privado `facial-photos`. Falhou aqui: o perfil já não aponta
//      para ela, e apertar de novo apaga (o nome é sempre `<id>.jpg`);
//   4) a marca de finalidade (`app_metadata.facial_finalidade` e a data da
//      autorização de pagar). Falhar aqui não volta erro: sem foto, a marca não
//      autoriza nada, e a próxima foto grava a dela;
//   5) auditoria.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const BUCKET = "facial-photos";
const TENTE_DE_NOVO = "Não conseguimos apagar a sua facial agora. Tente de novo em alguns minutos.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ ok: false, error: "Não autenticado" }, 401);

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    const caller = userData?.user;
    if (userErr || !caller) return json({ ok: false, error: "Sessão inválida" }, 401);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const uid = caller.id;

    // O caminho guardado no perfil, lido antes de o passo 1 apagá-lo.
    const { data: perfil, error: perfilErr } = await admin
      .from("profiles")
      .select("facial_photo_path")
      .eq("id", uid)
      .maybeSingle();
    if (perfilErr) {
      console.error("[FACIAL-APAGAR] perfil:", perfilErr.message);
      return json({ ok: false, error: TENTE_DE_NOVO }, 500);
    }

    // 1) O perfil.
    const { error: perfilUpdErr } = await admin
      .from("profiles")
      .update({ facial_photo_path: null, facial_consent_at: null, facial_synced_at: null })
      .eq("id", uid);
    if (perfilUpdErr) {
      console.error("[FACIAL-APAGAR] perfil update:", perfilUpdErr.message);
      return json({ ok: false, error: TENTE_DE_NOVO }, 500);
    }

    // 2) A assinatura da portaria (dado biométrico) e as falhas de preparo.
    for (const tabela of ["facial_descriptors", "facial_descriptor_falhas"]) {
      const { error } = await admin.from(tabela).delete().eq("profile_id", uid);
      if (error) {
        console.error(`[FACIAL-APAGAR] ${tabela}:`, error.message);
        return json({ ok: false, error: TENTE_DE_NOVO }, 500);
      }
    }

    // 3) A foto do cofre. Pela API de storage (DELETE direto em storage.objects
    //    tira a linha e deixa o arquivo). Arquivo que não existe não é erro. O
    //    caminho do perfil só vale se for do próprio titular.
    const fotos = new Set([`${uid}.jpg`]);
    const caminho = perfil?.facial_photo_path;
    if (typeof caminho === "string" && caminho.startsWith(uid)) fotos.add(caminho);
    const { error: fotoErr } = await admin.storage.from(BUCKET).remove([...fotos]);
    if (fotoErr) {
      console.error("[FACIAL-APAGAR] foto:", fotoErr.message);
      return json({ ok: false, error: TENTE_DE_NOVO }, 500);
    }

    // 4) A marca de finalidade. No Auth, chave com null sai do app_metadata e as
    //    outras chaves ficam (o Auth junta o que vem com o que já existe).
    try {
      const { error: metaErr } = await admin.auth.admin.updateUserById(uid, {
        app_metadata: { facial_finalidade: null, facial_pagamento_autorizado_em: null },
      });
      if (metaErr) console.warn("[FACIAL-APAGAR] marca de finalidade ficou:", metaErr.message);
    } catch (e) {
      console.warn("[FACIAL-APAGAR] marca de finalidade ficou:", e instanceof Error ? e.message : String(e));
    }

    // 5) Auditoria (o ator é o próprio titular). Falhar aqui não desfaz nada.
    await admin.from("audit_logs").insert({
      actor_id: uid,
      action: "facial_deleted_by_owner",
      target_type: "profile",
      target_id: uid,
      metadata: {
        carteira: "nao_tocada",
        portaria_do_parceiro: "pedido_ao_suporte",
        at: new Date().toISOString(),
      },
    }).then(({ error }) => { if (error) console.warn("[FACIAL-APAGAR] auditoria:", error.message); });

    return json({ ok: true });
  } catch (err) {
    console.error("[FACIAL-APAGAR] inesperado:", err instanceof Error ? err.message : String(err));
    return json({ ok: false, error: TENTE_DE_NOVO }, 500);
  }
});
