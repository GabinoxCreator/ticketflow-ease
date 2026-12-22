// Convite de convidados SEM CPF, SEM senha e sem conta (OS-540, Rio Bossa Nossa, 21/12/2026).
//
// A página pública `/convite/<token>` fala só com esta edge. Contrato com a tela:
// `_docs/os540-rio-bossa-nossa/contrato-edge.md` (raiz do workspace). Sempre POST com
// `{ acao, token, ... }`; a resposta é sempre `{ ok, code?, ... }`. Erro de regra vem com
// HTTP 200 e `ok:false`; limite de tentativas, 429 com `code:"limite"`; falha nossa, 500
// (ou 503) com `code:"erro"`.
//
// Ações:
//   • `info`      o que a página mostra, e grava o toque no link. Confirmado leva o QR
//                 Code e `email_ingresso_enviado`. Quem confirmou e teve o ingresso
//                 cancelado recebe `situacao: "cancelado"`, sem QR Code, sem código de
//                 entrada e sem ingressos (a leitura do banco decide, sem passo manual).
//   • `confirmar` nome, e-mail e celular. A emissão inteira (vaga, pedido de cortesia,
//                 ingresso, promoção) roda na função do banco `convite_confirmar`, numa
//                 transação só. Chamar de novo devolve o mesmo resultado.
//   • `facial`    a foto, SÓ com o aceite na mesma chamada. Na etapa 1 ela é capturada e
//                 guardada; reconhecer no totem é a etapa 3.
//   • `recusar`   "não vou poder ir", para quem ainda não confirmou.
//
// Regras que não se quebra:
//   • Quem identifica o convidado é o TOKEN do link pessoal. O QR Code só aparece para
//     quem tem o token e já confirmou. Nunca por busca de e-mail.
//   • Nunca CPF inventado, nunca conta nem perfil para o convidado.
//   • Facial sem aceite não entra: o servidor grava o aceite (versão do texto, data, IP e
//     navegador) ANTES da foto. A foto vai para o cofre privado `facial-photos`, na pasta
//     `convidados/`, e não sai daqui: nada para o Marcel, nada para a carteira.
//   • O e-mail do ingresso é o do festival (`_shared/conviteEmailIngresso.ts`), registrado em
//     `convite_envios`. Nunca `sendOrderConfirmationEmailSafe`.
//   • Log sem dado pessoal: nem nome, nem e-mail, nem celular, nem token, nem IP.
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { checkRateLimit, getClientIp } from "../_shared/rateLimit.ts";
import { normalizarNomePessoa, validarNomePessoa } from "../_shared/nomePessoa.ts";
import { quandoDasDatas } from "../_shared/conviteEmailConvite.ts";
import { enviarIngresso, type Visao } from "../_shared/conviteCorreio.ts";

const SYSTEM_ACTOR = "95628c4a-8040-44ed-83c5-d6a5b8793926";
const BUCKET = "facial-photos";
const PASTA = "convidados";
const MAX_FOTO = 1024 * 1024; // 1 MB, a mesma régua da `facial-enroll`
const MAX_CORPO = 2_000_000; // a foto em base64 cabe com folga

// ---------------------------------------------------------------------------------------
// O texto do aceite da facial mora AQUI, com versão. A página recebe pelo `info` e devolve
// a versão no `facial`: versão diferente, o servidor recusa e não guarda nada.
// ⚠️ Mudou uma vírgula do texto, muda a versão. [A CONFIRMAR: texto espera o OK do Gabriel.]
// ---------------------------------------------------------------------------------------
const ACEITE_VERSAO = "convite-v1";
const POLITICA_URL = "https://festpag.digital/privacidade";

function textoDoAceite(festival: string): string {
  return [
    `Autorizo a FestPag a usar a foto da minha facial para me reconhecer na entrada do festival ${festival}.`,
    "Quem trata estes dados é a FestPag, e eles servem só para a entrada no festival.",
    "A foto e a identificação facial feita a partir dela ficam guardadas até eu pedir para apagar.",
    "Posso pedir a qualquer momento ao atendimento da FestPag, pelo WhatsApp (11) 5304-6659.",
    "A facial é opcional: sem ela, eu entro pelo QR Code do meu ingresso.",
  ].join(" ");
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json", ...extra },
    status,
  });

const log = (event: string, data?: unknown) => {
  try {
    console.log(JSON.stringify({ scope: "convite", event, data: data ?? null }));
  } catch {
    console.log(`[convite] ${event}`);
  }
};

type Acao = "info" | "confirmar" | "facial" | "recusar";
const ACOES: Acao[] = ["info", "confirmar", "facial", "recusar"];

// Tetos por rede e por link, em 10 minutos. O da rede é folgado (o Wi-Fi do escritório e o
// CGNAT da operadora põem muita gente atrás do mesmo número); a trava séria é por link.
// ⚠️ Etapa 2 (link compartilhado dentro de uma empresa): rever o teto de `confirmar` por rede.
const LIMITES: Record<Acao, { rede: number; link: number }> = {
  info: { rede: 300, link: 120 },
  confirmar: { rede: 40, link: 10 },
  facial: { rede: 40, link: 8 },
  recusar: { rede: 40, link: 10 },
};

const TOKEN_OK = /^[a-z0-9]{20,64}$/;
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_OK = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFIXO_DA_FOTO = "data:image/jpeg;base64,";

async function resumoDoToken(token: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return Array.from(bytes.slice(0, 12)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Limite de tentativas. Falha FECHADO: se a conferência não responde, ninguém passa. */
async function limitar(admin: any, chave: string, max: number): Promise<Response | null> {
  const r = await checkRateLimit(admin, chave, max, 600, 300);
  if (r.allowed) return null;
  if (r.unavailable) return json({ ok: false, code: "erro" }, 503, { "Retry-After": String(r.retryAfter) });
  return json({ ok: false, code: "limite", retry_after_seconds: r.retryAfter }, 429, {
    "Retry-After": String(r.retryAfter),
  });
}

function decodificar(base64: string): Uint8Array | null {
  try {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function ver(admin: any, token: string, tocar: boolean): Promise<Visao | { ok: false; code: string }> {
  const { data, error } = await admin.rpc("convite_ver", { _token: token, _tocar: tocar });
  if (error) throw new Error("convite_ver:" + (error.message ?? "erro"));
  return (data ?? { ok: false, code: "link_invalido" }) as Visao | { ok: false; code: string };
}

function aceiteParaATela(v: Visao) {
  return { versao: ACEITE_VERSAO, texto: textoDoAceite(v.campanha.nome), politica_url: POLITICA_URL };
}

function campanhaParaATela(v: Visao) {
  const quando = String(v._interno.textos?.quando ?? "").trim() || quandoDasDatas(v.eventos.map((e) => e.data));
  return { ...v.campanha, quando };
}

/**
 * O que vai para a tela: sem `_interno` e sem `aberto`.
 * `situacao` já vem do banco como a situação DE VERDADE: quem confirmou e ficou sem nenhum
 * ingresso vivo (o ingresso foi cancelado) chega aqui como "cancelado". Só "confirmado"
 * leva QR Code, código de entrada e ingressos: nunca sai QR Code sem ingresso vivo.
 */
function paraATela(v: Visao, emailIngressoEnviado?: boolean) {
  const confirmado = v.convidado.situacao === "confirmado" && v.ingressos.length > 0 && Boolean(v.qr);
  return {
    ok: true,
    campanha: campanhaParaATela(v),
    lista: v.lista,
    // Lista de nomes pode chegar sem celular (e, na etapa 2, sem e-mail): a tela recebe vazio.
    convidado: { ...v.convidado, email: v.convidado.email ?? "", celular: v.convidado.celular ?? "" },
    eventos: v.eventos,
    facial: v.facial,
    aceite_facial: aceiteParaATela(v),
    ingressos: confirmado ? v.ingressos : [],
    ...(confirmado
      ? { codigo_entrada: v.codigo_entrada, qr: v.qr, email_ingresso_enviado: emailIngressoEnviado === true }
      : {}),
  };
}

async function auditar(admin: any, action: string, convidadoId: string, metadata: unknown) {
  try {
    await admin.from("audit_logs").insert({
      actor_id: SYSTEM_ACTOR, action, target_type: "convite_convidado", target_id: convidadoId, metadata,
    });
  } catch (_) { /* falha do log nunca derruba a ação */ }
}

/** O e-mail do ingresso já saiu para este convidado? (o ingresso, ou um reenvio depois dele) */
async function ingressoJaFoiPorEmail(admin: any, convidadoId: string): Promise<boolean> {
  const { data } = await admin
    .from("convite_envios")
    .select("tipo, situacao, criado_em")
    .eq("convidado_id", convidadoId)
    .in("tipo", ["ingresso", "reenvio"])
    .order("criado_em", { ascending: true });
  const linhas = (data ?? []) as Array<{ tipo: string; situacao: string }>;
  const desde = linhas.findIndex((l) => l.tipo === "ingresso");
  if (desde < 0) return false;
  return linhas.slice(desde).some((l) => ["enviado", "entregue", "aberto"].includes(l.situacao));
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, code: "erro" }, 405);

  let acao: Acao | null = null;
  try {
    if (Number(req.headers.get("content-length") ?? "0") > MAX_CORPO) {
      return json({ ok: false, code: "facial_invalida", motivo: "tamanho" });
    }
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    acao = ACOES.find((a) => a === body?.acao) ?? null;
    if (!acao) return json({ ok: false, code: "erro" }, 400);

    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!TOKEN_OK.test(token)) return json({ ok: false, code: "link_invalido" });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );

    const ip = getClientIp(req);
    const porRede = await limitar(admin, `convite:${acao}:rede:${ip}`, LIMITES[acao].rede);
    if (porRede) return porRede;
    const porLink = await limitar(admin, `convite:${acao}:link:${await resumoDoToken(token)}`, LIMITES[acao].link);
    if (porLink) return porLink;

    // ------------------------------------------------------------------------- info
    if (acao === "info") {
      const v = await ver(admin, token, true);
      if (!v.ok) return json({ ok: false, code: v.code || "link_invalido" });
      const situacao = v.convidado.situacao;
      // Lista ou campanha fechada: quem já confirmou continua vendo o ingresso, e quem teve
      // o ingresso cancelado continua vendo que foi cancelado.
      if (!v.aberto && situacao !== "confirmado" && situacao !== "cancelado") {
        return json({ ok: false, code: "convite_encerrado", campanha: campanhaParaATela(v) });
      }
      // O ingresso já saiu por e-mail? Só interessa a quem está confirmado. Se a leitura
      // falhar, a tela recebe `false` (oferece o reenvio), nunca um erro.
      let emailIngressoEnviado = false;
      if (situacao === "confirmado") {
        try {
          emailIngressoEnviado = await ingressoJaFoiPorEmail(admin, v._interno.convidado_id);
        } catch (_) { /* fica false */ }
      }
      return json(paraATela(v, emailIngressoEnviado));
    }

    // ---------------------------------------------------------------------- recusar
    if (acao === "recusar") {
      const { data, error } = await admin.rpc("convite_recusar", { _token: token });
      if (error) throw new Error("convite_recusar:" + (error.message ?? "erro"));
      const r = (data ?? {}) as { ok?: boolean; code?: string; situacao?: string };
      if (!r.ok) return json({ ok: false, code: r.code || "erro", ...(r.situacao ? { situacao: r.situacao } : {}) });
      log("recusou", {});
      return json({ ok: true, situacao: "nao_vai" });
    }

    // -------------------------------------------------------------------- confirmar
    if (acao === "confirmar") {
      const erroDoNome = validarNomePessoa(body?.nome);
      const nome = normalizarNomePessoa(body?.nome);
      if (erroDoNome || nome.length > 120) return json({ ok: false, code: "dados_invalidos", campo: "nome" });

      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!EMAIL_OK.test(email) || email.length > 200) return json({ ok: false, code: "dados_invalidos", campo: "email" });

      // Celular com DDD: 10 ou 11 dígitos. Veio com o 55 na frente, tira.
      let celular = String(body?.celular ?? "").replace(/\D/g, "");
      if ((celular.length === 12 || celular.length === 13) && celular.startsWith("55")) celular = celular.slice(2);
      if (celular.length < 10 || celular.length > 13) return json({ ok: false, code: "dados_invalidos", campo: "celular" });

      let dias: string[] | null = null;
      if (Array.isArray(body?.dias)) {
        const lista = (body!.dias as unknown[]).filter((d): d is string => typeof d === "string" && UUID_OK.test(d));
        dias = [...new Set(lista)].slice(0, 10);
      }

      const { data, error } = await admin.rpc("convite_confirmar", {
        _token: token,
        _nome: nome,
        _email: email,
        _celular: celular,
        _dias: dias,
        _lembrete_whatsapp: body?.lembrete_whatsapp === true,
      });
      if (error) throw new Error("convite_confirmar:" + (error.message ?? "erro"));
      const r = (data ?? {}) as {
        ok?: boolean; code?: string; campo?: string; motivo?: string; repetido?: boolean;
        convidado_id?: string; envio_id?: string | null; codigo_entrada?: string; qr?: string;
        ingressos?: unknown[];
      };
      if (!r.ok) {
        log("confirmar_recusado", { code: r.code ?? null, motivo: r.motivo ?? null });
        return json({
          ok: false, code: r.code || "erro",
          ...(r.campo ? { campo: r.campo } : {}),
          ...(r.motivo ? { motivo: r.motivo } : {}),
        });
      }

      // E-mail do ingresso: só a chamada que emitiu manda (a linha do envio nasceu dentro
      // da transação). Falha aqui nunca derruba a confirmação: o ingresso está na tela.
      let emailEnviado = false;
      try {
        if (!r.repetido && r.envio_id) {
          const v = await ver(admin, token, false);
          emailEnviado = v.ok ? await enviarIngresso(admin, r.envio_id, v) : false;
        } else if (r.convidado_id) {
          emailEnviado = await ingressoJaFoiPorEmail(admin, r.convidado_id);
        }
      } catch (e) {
        log("email_do_ingresso_falhou", { convidado_id: r.convidado_id ?? null, erro: String((e as Error)?.message ?? e).slice(0, 200) });
      }

      log("confirmou", {
        convidado_id: r.convidado_id ?? null, repetido: r.repetido === true,
        ingressos: Array.isArray(r.ingressos) ? r.ingressos.length : 0, email: emailEnviado,
      });
      return json({
        ok: true,
        situacao: "confirmado",
        codigo_entrada: r.codigo_entrada,
        qr: r.qr,
        email_enviado: emailEnviado,
        ingressos: r.ingressos ?? [],
      });
    }

    // ----------------------------------------------------------------------- facial
    const v = await ver(admin, token, false);
    if (!v.ok) return json({ ok: false, code: v.code || "link_invalido" });
    // Ingresso cancelado depois de confirmar: o link não guarda facial nova.
    if (v.convidado.situacao === "cancelado") return json({ ok: false, code: "link_invalido" });
    if (v.convidado.situacao !== "confirmado") return json({ ok: false, code: "nao_confirmado" });
    const convidadoId = v._interno.convidado_id;

    // Sem o aceite, e sem a versão do texto que a pessoa leu, nada é guardado.
    if (body?.aceite !== true) return json({ ok: false, code: "facial_invalida", motivo: "sem_aceite" });
    if (body?.versao_aceite !== ACEITE_VERSAO) {
      return json({ ok: false, code: "facial_invalida", motivo: "versao_do_aceite", aceite_facial: aceiteParaATela(v) });
    }

    const foto = typeof body?.foto === "string" ? body.foto : "";
    if (!foto.startsWith(PREFIXO_DA_FOTO)) return json({ ok: false, code: "facial_invalida", motivo: "formato" });
    const bytes = decodificar(foto.slice(PREFIXO_DA_FOTO.length));
    if (!bytes || bytes.length < 3) return json({ ok: false, code: "facial_invalida", motivo: "formato" });
    if (bytes.length > MAX_FOTO) return json({ ok: false, code: "facial_invalida", motivo: "tamanho" });
    // Assinatura de arquivo JPEG (FF D8 FF): não aceitamos outro formato.
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      return json({ ok: false, code: "facial_invalida", motivo: "formato" });
    }

    const agora = new Date().toISOString();
    const caminho = `${PASTA}/${convidadoId}.jpg`;

    // 1) O aceite primeiro. Aceite sem foto é inofensivo; foto sem aceite não pode existir.
    //    `foto_path` não entra aqui: numa recaptura, a foto anterior segue valendo até a
    //    nova subir.
    const { error: aceiteErr } = await admin.from("convite_faciais").upsert({
      convidado_id: convidadoId,
      aceite_em: agora,
      aceite_versao: ACEITE_VERSAO,
      aceite_ip: ip,
      aceite_navegador: (req.headers.get("user-agent") ?? "").slice(0, 300) || null,
      apagada_em: null,
      apagada_por: null,
      falha_motivo: null,
      atualizado_em: agora,
    }, { onConflict: "convidado_id" });
    if (aceiteErr) throw new Error("aceite_nao_gravado:" + (aceiteErr.message ?? "erro"));

    // 2) A foto, no cofre privado, na pasta dos convidados (nunca na raiz).
    const { error: upErr } = await admin.storage.from(BUCKET).upload(caminho, bytes, {
      contentType: "image/jpeg",
      upsert: true,
    });
    if (upErr) {
      await admin.from("convite_faciais")
        .update({ falha_motivo: "foto_nao_guardada", atualizado_em: new Date().toISOString() })
        .eq("convidado_id", convidadoId).then(() => {}, () => {});
      log("facial_foto_nao_guardada", { convidado_id: convidadoId });
      return json({ ok: false, code: "erro" }, 500);
    }

    // 3) Liga a foto ao aceite. Foto nova: a assinatura antiga (etapa 3) não vale mais.
    const { error: ligaErr } = await admin.from("convite_faciais")
      .update({ foto_path: caminho, modelo: null, assinatura: null, preparada_em: null, atualizado_em: new Date().toISOString() })
      .eq("convidado_id", convidadoId);
    if (ligaErr) {
      // Sem a ligação, a foto recém-subida ficaria solta no cofre: tira (só se não havia
      // uma anterior no mesmo caminho, que segue ligada ao aceite).
      if (!v.facial.cadastrada) {
        await admin.storage.from(BUCKET).remove([caminho]).then(() => {}, () => {});
      }
      throw new Error("facial_nao_ligada:" + (ligaErr.message ?? "erro"));
    }

    await auditar(admin, "convite_facial_cadastrada", convidadoId, {
      aceite_versao: ACEITE_VERSAO, recaptura: v.facial.cadastrada === true,
    });
    log("facial_cadastrada", { convidado_id: convidadoId, recaptura: v.facial.cadastrada === true });
    return json({ ok: true, facial: { cadastrada: true } });
  } catch (e) {
    log("erro", { acao, erro: String((e as Error)?.message ?? e).slice(0, 300) });
    return json({ ok: false, code: "erro" }, 500);
  }
});
