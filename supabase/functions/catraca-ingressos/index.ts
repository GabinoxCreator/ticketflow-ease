// Edge: catraca-ingressos
// Lista SÓ DE LEITURA de TODOS os ingressos de um evento, um por linha, para o
// sistema do Marcel (catraca facial e totem de check-in dele) puxar a lista
// inteira e alimentar a portaria, inclusive sem internet. Nasceu em 11/12/2026
// (OS-501), da ligação Gabriel × Marcel: "manda tudo que foi vendido e aprovado,
// sem filtro, que eu consulto e fico alimentando".
//
// Diferença para a `catraca-consulta` (OS-176), que continua no ar sem mudança:
// aquela agrupa por CPF e não traz o código do QR; esta devolve cada ingresso
// com o código do QR, o código curto, o CPF e o nome, inclusive o ingresso sem
// CPF (que só entra pelo QR).
//
// NUNCA escreve: nenhum UPDATE, INSERT ou RPC que mude estado. Quem dá baixa
// continua sendo a `facial-checkin` (CPF/rosto) e a `partner-checkin` (QR).
//
// Mesmo critério das portas: ingresso de pedido `paid`, status `valid` ou `used`.
// Dono = o TITULAR (`tickets.holder_cpf`, acompanhante e transferido, OS-357) e,
// sem titular, quem comprou (`orders.customer_cpf`). Ingresso válido com
// reembolso em análise NÃO entra (o banco recusa a baixa dele).
//
// Uso:
//   GET  ?event_id=<uuid>[&status=valido|usado]   ou  POST {"event_id": "...", "status": "..."}
//   GET  sem event_id                               → eventos de ontem em diante (para achar o id)
//
// Auth: verify_jwt=false (servidor do Marcel, sem sessão Supabase), em troca
// x-api-key == MARCEL_CHECKIN_KEY, a mesma chave da portaria dele. Só a dele: a
// chave do nosso totem não lista ninguém. Sem o secret, recusa tudo (fail-closed).
//
// LGPD: devolve só o que a portaria usa (código, CPF, nome, tipo, assento e a
// facial); nunca e-mail ou telefone. Lista sempre presa a UM evento.
// Nenhum CPF sai no log (só contagens).
//
// FACIAL (12/12/2026, pedido do Marcel no dia do Fogo & Fumaça: "essa consulta
// não veio as faciais de quem tem"; decisão do Gabriel: levar as faciais na API).
// Quem tem facial com consentimento vem com `facial_url`: link ASSINADO e
// temporário (FACIAL_LINK_HORAS) da foto no bucket privado `facial-photos`, para
// a catraca baixar e cadastrar localmente. A foto não passa pelo JSON (400
// pessoas em base64 dariam dezenas de MB). Link vencido = chamar a rota de novo.
// `facial_uid` é o mesmo uid que a `facial-enroll` manda ao Marcel no push.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { unformatCPF } from "../_shared/cpf.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGINA = 1000; // limite de linhas por leitura do PostgREST
const LOTE_IN = 150; // ids por filtro .in(), para a URL não estourar
const FACIAL_BUCKET = "facial-photos";
const FACIAL_LINK_HORAS = 24; // o dia do evento inteiro; vencido, puxar a lista de novo
const FACIAL_TEMPO_MS = 8000; // passou disso, a lista sai sem as fotos

type TicketRow = {
  id: string;
  ticket_code: string;
  status: string;
  validated_at: string | null;
  holder_cpf: string | null;
  holder_name: string | null;
  seat_label: string | null;
  lot_id: string | null;
  orders: { customer_cpf: string | null; customer_name: string | null; user_id: string | null } | null;
};

function emLotes<T>(lista: T[], tamanho = LOTE_IN): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

/** Data de hoje em São Paulo (AAAA-MM-DD), menos `dias`. */
function diaSP(dias = 0): string {
  const agora = new Date(Date.now() - dias * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    // ---------- 1. Auth: x-api-key vs secret em env (fail-closed) ----------
    const chave = Deno.env.get("MARCEL_CHECKIN_KEY");
    if (!chave) {
      console.error("[CATRACA-INGRESSOS] MARCEL_CHECKIN_KEY ausente — recusando");
      return json({ error: "service_unavailable" }, 500);
    }
    if (req.headers.get("x-api-key") !== chave) {
      return json({ error: "unauthorized" }, 401);
    }

    // ---------- 2. Input (query string no GET, corpo JSON no POST) ----------
    let eventoParam: unknown;
    let statusParam: unknown;
    if (req.method === "GET") {
      const url = new URL(req.url);
      eventoParam = url.searchParams.get("event_id") ?? undefined;
      statusParam = url.searchParams.get("status") ?? undefined;
    } else {
      let body: { event_id?: unknown; status?: unknown } | null;
      try {
        body = await req.json();
      } catch {
        return json({ error: "invalid_body" }, 400);
      }
      eventoParam = body?.event_id;
      statusParam = body?.status;
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // ---------- 2a. Sem event_id: a lista de eventos, para achar o id ----------
    if (eventoParam === undefined || eventoParam === null || eventoParam === "") {
      const { data, error } = await supabase
        .from("events")
        .select("id, title, date, time, city")
        .eq("status", "published")
        .gte("date", diaSP(1))
        .order("date", { ascending: true })
        .order("time", { ascending: true })
        .limit(200);
      if (error) {
        console.error("[CATRACA-INGRESSOS] eventos", { error: error.message });
        return json({ error: "internal_error" }, 503);
      }
      return json({
        gerado_em: new Date().toISOString(),
        eventos: (data ?? []).map((e) => ({
          id: e.id,
          nome: e.title,
          data: e.date,
          hora: e.time ?? null,
          cidade: e.city ?? null,
        })),
      });
    }

    const eventId = typeof eventoParam === "string" ? eventoParam.trim() : "";
    if (!UUID_RE.test(eventId)) {
      return json({ error: "invalid_request", message: "event_id deve ser um uuid" }, 400);
    }

    let filtroStatus: "valid" | "used" | null = null;
    if (statusParam !== undefined && statusParam !== null && statusParam !== "") {
      if (statusParam === "valido") filtroStatus = "valid";
      else if (statusParam === "usado") filtroStatus = "used";
      else return json({ error: "invalid_request", message: "status deve ser 'valido' ou 'usado'" }, 400);
    }

    // ---------- 3. Evento e janela de check-in ----------
    const { data: evento, error: eventoErr } = await supabase
      .from("events")
      .select("id, title, date, time")
      .eq("id", eventId)
      .maybeSingle();
    if (eventoErr) {
      console.error("[CATRACA-INGRESSOS] evento", { event_id: eventId, error: eventoErr.message });
      return json({ error: "internal_error" }, 503);
    }
    if (!evento) return json({ error: "event_not_found" }, 404);

    // Só informa: a lista sai com a janela aberta ou fechada (a catraca pode puxar
    // na véspera). Quem barra fora da janela são as portas que dão baixa.
    const { data: janelaRows } = await supabase.rpc("is_event_checkin_open", { _event_id: eventId });
    const janela = Array.isArray(janelaRows) ? janelaRows[0] : janelaRows;

    // ---------- 4. Ingressos do evento (paginado) ----------
    const tickets: TicketRow[] = [];
    const statusBusca = filtroStatus ? [filtroStatus] : ["valid", "used"];
    for (let de = 0; ; de += PAGINA) {
      const { data, error } = await supabase
        .from("tickets")
        .select(
          "id, ticket_code, status, validated_at, holder_cpf, holder_name, seat_label, lot_id, orders!inner(customer_cpf, customer_name, user_id, status)",
        )
        .eq("event_id", eventId)
        .in("status", statusBusca)
        .eq("orders.status", "paid")
        .order("id", { ascending: true })
        .range(de, de + PAGINA - 1);
      if (error) {
        console.error("[CATRACA-INGRESSOS] ingressos", { event_id: eventId, error: error.message });
        return json({ error: "internal_error" }, 503);
      }
      const pagina = (data ?? []) as unknown as TicketRow[];
      tickets.push(...pagina);
      if (pagina.length < PAGINA) break;
    }

    // ---------- 5. Reembolso em análise: sai da lista (fail-closed) ----------
    const validosIds = tickets.filter((t) => t.status === "valid").map((t) => t.id);
    const emReembolso = new Set<string>();
    for (const lote of emLotes(validosIds)) {
      const { data, error } = await supabase
        .from("reembolso_ingressos")
        .select("ticket_id, reembolsos!inner(status)")
        .in("ticket_id", lote)
        .eq("reembolsos.status", "solicitado");
      if (error) {
        // Sem saber do reembolso, não dá para dizer quais valem.
        console.error("[CATRACA-INGRESSOS] reembolso", { event_id: eventId, error: error.message });
        return json({ error: "internal_error" }, 503);
      }
      for (const r of (data ?? []) as { ticket_id: string }[]) emReembolso.add(r.ticket_id);
    }
    const lista = tickets.filter((t) => !emReembolso.has(t.id));

    // ---------- 6. Nome do tipo de ingresso (lote) ----------
    const lotIds = [...new Set(lista.map((t) => t.lot_id).filter((x): x is string => Boolean(x)))];
    const nomeDoLote = new Map<string, string>();
    for (const lote of emLotes(lotIds)) {
      const { data, error } = await supabase.from("event_lots").select("id, name").in("id", lote);
      if (error) {
        console.error("[CATRACA-INGRESSOS] lotes", { event_id: eventId, error: error.message });
        return json({ error: "internal_error" }, 503);
      }
      for (const l of (data ?? []) as { id: string; name: string | null }[]) {
        if (l.name) nomeDoLote.set(l.id, l.name);
      }
    }

    // ---------- 7. Dono de cada ingresso e se tem facial ----------
    // Mesmo critério da `catraca-consulta`: facial = perfil com foto e consentimento,
    // achado pelo CPF do perfil ou (sem titular) pela conta que fez o pedido.
    const dono = (t: TicketRow) => {
      const titular = unformatCPF(t.holder_cpf ?? "");
      if (titular.length === 11) {
        return { cpf: titular, nome: t.holder_name?.trim() || null, userId: null as string | null };
      }
      const comprador = unformatCPF(t.orders?.customer_cpf ?? "");
      return {
        cpf: comprador.length === 11 ? comprador : null,
        nome: t.holder_name?.trim() || t.orders?.customer_name?.trim() || null,
        userId: t.orders?.user_id ?? null,
      };
    };
    const donos = lista.map(dono);
    const cpfs = [...new Set(donos.map((d) => d.cpf).filter((x): x is string => Boolean(x)))];
    const userIds = [...new Set(donos.map((d) => d.userId).filter((x): x is string => Boolean(x)))];

    type Perfil = { id: string; cpf: string | null; facial_synced_at: string | null; facial_photo_path: string };
    const facialPorCpf = new Map<string, boolean>(); // cpf -> já enviada ao Marcel?
    const facialPorUser = new Map<string, boolean>();
    // Foto de cada dono: perfil (uid) e caminho no bucket, por CPF e por conta.
    const fotoPorCpf = new Map<string, { uid: string; path: string }>();
    const fotoPorUser = new Map<string, { uid: string; path: string }>();
    const lerPerfis = async (coluna: "cpf" | "id", valores: string[]) => {
      for (const lote of emLotes(valores)) {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, cpf, facial_synced_at, facial_photo_path")
          .in(coluna, lote)
          .not("facial_photo_path", "is", null)
          .not("facial_consent_at", "is", null);
        if (error) throw error;
        for (const pf of (data ?? []) as Perfil[]) {
          const enviada = Boolean(pf.facial_synced_at);
          const cpf = unformatCPF(pf.cpf ?? "");
          if (cpf) facialPorCpf.set(cpf, (facialPorCpf.get(cpf) ?? false) || enviada);
          facialPorUser.set(pf.id, enviada);
          const foto = { uid: pf.id, path: pf.facial_photo_path };
          // Mais de um perfil com o mesmo CPF: fica o primeiro (ordem do banco).
          if (cpf && !fotoPorCpf.has(cpf)) fotoPorCpf.set(cpf, foto);
          fotoPorUser.set(pf.id, foto);
        }
      }
    };
    try {
      await lerPerfis("cpf", cpfs);
      await lerPerfis("id", userIds);
    } catch (error) {
      console.error("[CATRACA-INGRESSOS] perfis", { event_id: eventId, error });
      return json({ error: "internal_error" }, 503);
    }

    // ---------- 8. Link assinado da foto de quem tem facial ----------
    // Mesmo dono da regra acima: pelo CPF e, sem titular, pela conta do pedido.
    const fotoDoDono = (d: { cpf: string | null; userId: string | null }) =>
      (d.cpf ? fotoPorCpf.get(d.cpf) : undefined) ?? (d.userId ? fotoPorUser.get(d.userId) : undefined) ?? null;
    const caminhos = [...new Set(donos.map(fotoDoDono).filter((f): f is { uid: string; path: string } => Boolean(f)).map((f) => f.path))];
    // A foto NUNCA derruba a lista: qualquer erro ou demora do storage deixa só a
    // `facial_url` nula (QR e CPF seguem valendo) e `facial_links_ok` = false.
    const linkPorCaminho = new Map<string, string>();
    let facialLinksOk = true;
    const assinarTudo = async () => {
      for (const lote of emLotes(caminhos, 100)) {
        const { data, error } = await supabase.storage
          .from(FACIAL_BUCKET)
          .createSignedUrls(lote, FACIAL_LINK_HORAS * 3600);
        if (error) {
          facialLinksOk = false;
          console.error("[CATRACA-INGRESSOS] links da facial", { event_id: eventId, error: error.message });
          continue;
        }
        for (const s of data ?? []) {
          if (s.path && s.signedUrl && !s.error) linkPorCaminho.set(s.path, s.signedUrl);
          else facialLinksOk = false;
        }
      }
    };
    let relogio: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        assinarTudo(),
        new Promise<never>((_, falha) => {
          relogio = setTimeout(() => falha(new Error("tempo_esgotado")), FACIAL_TEMPO_MS);
        }),
      ]);
    } catch (error) {
      facialLinksOk = false;
      linkPorCaminho.clear(); // tudo ou nada: sem meia lista de fotos depois do tempo
      console.error("[CATRACA-INGRESSOS] links da facial", {
        event_id: eventId,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      clearTimeout(relogio);
    }
    const facialExpiraEm = new Date(Date.now() + FACIAL_LINK_HORAS * 3600_000).toISOString();

    const ingressos = lista.map((t, i) => {
      const d = donos[i];
      const foto = fotoDoDono(d);
      const facialUrl = foto ? linkPorCaminho.get(foto.path) ?? null : null;
      const flags = [
        d.cpf ? facialPorCpf.get(d.cpf) : undefined,
        d.userId ? facialPorUser.get(d.userId) : undefined,
      ].filter((f): f is boolean => f !== undefined);
      return {
        ingresso_id: t.id,
        codigo_qr: t.ticket_code,
        codigo_curto: t.ticket_code.slice(0, 8).toUpperCase(),
        status: t.status === "used" ? "usado" : "valido",
        usado_em: t.status === "used" ? t.validated_at : null,
        cpf: d.cpf,
        nome: d.nome,
        tipo: (t.lot_id && nomeDoLote.get(t.lot_id)) || null,
        assento: t.seat_label ?? null,
        tem_facial: flags.length > 0,
        facial_enviada_ao_marcel: flags.some(Boolean),
        facial_uid: foto?.uid ?? null,
        facial_url: facialUrl,
      };
    }).sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"));

    const validos = ingressos.filter((x) => x.status === "valido").length;
    console.log("[CATRACA-INGRESSOS] ok", {
      event_id: eventId,
      filtro: filtroStatus,
      ingressos: ingressos.length,
      validos,
      fora_por_reembolso: emReembolso.size,
      com_foto: ingressos.filter((x) => x.facial_url).length,
    });

    return json({
      evento: {
        id: evento.id,
        nome: evento.title,
        data: evento.date,
        hora: evento.time ?? null,
        checkin_aberto: Boolean(janela?.is_open),
        checkin_abre_em: janela?.starts_at ?? null,
        checkin_fecha_em: janela?.ends_at ?? null,
      },
      gerado_em: new Date().toISOString(),
      total_ingressos: ingressos.length,
      total_validos: validos,
      total_usados: ingressos.length - validos,
      total_sem_cpf: ingressos.filter((x) => !x.cpf).length,
      total_com_facial: ingressos.filter((x) => x.facial_url).length,
      facial_links_ok: facialLinksOk,
      facial_url_expira_em: linkPorCaminho.size > 0 ? facialExpiraEm : null,
      ingressos,
    });
  } catch (error) {
    console.error("[CATRACA-INGRESSOS] error:", error);
    return json({ error: "internal_error" }, 500);
  }
});
