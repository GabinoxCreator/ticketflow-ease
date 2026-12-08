// deno test --no-lock --allow-net --allow-env --allow-run --allow-read supabase/functions/facial-apagar-minha/index.test.ts
//
// OS-482: "Apagar a minha facial" no perfil, sem excluir a conta. Roda a edge DE
// VERDADE (o index.ts) num processo à parte, com o Supabase do site e a carteira
// trocados por servidores de mentira que anotam tudo o que a edge pede (o
// caminho, o filtro e o corpo). Mesmo molde do teste da delete-my-account
// (OS-422). A edge escuta na porta 8000 (padrão do Deno.serve): ela precisa estar livre.
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

const UID = "0a482000-0000-4000-8000-000000000482";
const CPF = "52998224725";
const SEGREDO = "segredo-de-teste-da-federacao-os482";
const PORTA_SUPABASE = 54582;
const PORTA_CARTEIRA = 54583;
const EDGE = "http://127.0.0.1:8000";

type Perfil = { cpf: string | null; facial_photo_path: string | null };
interface Cena {
  perfil: Perfil;
  carteira: () => Response;
  falhar?: string; // rota que responde erro
}
interface Pedido { rota: string; busca: string; corpo: unknown }

const pedidos: Pedido[] = [];
const corposDaCarteira: Array<{ segredo: string | null; corpo: unknown }> = [];
let cena: Cena;

const MUDAM = [
  "PATCH /rest/v1/profiles",
  "DELETE /rest/v1/facial_descriptors",
  "DELETE /rest/v1/facial_descriptor_falhas",
  "DELETE /storage/v1/object/facial-photos",
  `PUT /auth/v1/admin/users/${UID}`,
  "POST /rest/v1/audit_logs",
];
const rotas = () => pedidos.map((p) => p.rota);
const pedido = (rota: string) => pedidos.find((p) => p.rota === rota);

function supabaseDeMentira() {
  return Deno.serve({ port: PORTA_SUPABASE, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    const rota = `${req.method} ${url.pathname}`;
    const texto = await req.text();
    let corpo: unknown = null;
    try { corpo = texto ? JSON.parse(texto) : null; } catch { corpo = texto; }
    pedidos.push({ rota, busca: url.search, corpo });
    if (cena.falhar === rota) return Response.json({ message: "falha de mentira" }, { status: 500 });
    if (rota === "GET /auth/v1/user") {
      return Response.json({ id: UID, aud: "authenticated", role: "authenticated", email: "teste@festpag.invalid", app_metadata: { facial_finalidade: "entrada_e_pagamento", idade_conferida: { maior: true } }, user_metadata: {} });
    }
    if (rota === "GET /rest/v1/profiles") return Response.json([cena.perfil]);
    if (rota === "DELETE /storage/v1/object/facial-photos") return Response.json([]);
    if (rota.startsWith("PATCH /rest/v1/") || rota.startsWith("DELETE /rest/v1/")) return new Response(null, { status: 204 });
    if (rota === "POST /rest/v1/audit_logs") return new Response(null, { status: 201 });
    if (rota === `PUT /auth/v1/admin/users/${UID}`) return Response.json({ id: UID });
    return Response.json({ message: `rota não prevista: ${rota}` }, { status: 500 });
  });
}

function carteiraDeMentira() {
  return Deno.serve({ port: PORTA_CARTEIRA, hostname: "127.0.0.1", onListen: () => {} }, async (req) => {
    const url = new URL(req.url);
    pedidos.push({ rota: `CARTEIRA ${req.method} ${url.pathname}`, busca: "", corpo: null });
    let corpo: unknown = null;
    try { corpo = await req.json(); } catch { corpo = null; }
    corposDaCarteira.push({ segredo: req.headers.get("x-link-secret"), corpo });
    return cena.carteira();
  });
}

async function subirEdge(carteiraUrl: string): Promise<Deno.ChildProcess> {
  const arquivo = new URL("./index.ts", import.meta.url).pathname;
  const filho = new Deno.Command(Deno.execPath(), {
    args: ["run", "--no-lock", "--allow-net", "--allow-env", arquivo],
    env: {
      SUPABASE_URL: `http://127.0.0.1:${PORTA_SUPABASE}`,
      SUPABASE_ANON_KEY: "anon-de-mentira",
      SUPABASE_SERVICE_ROLE_KEY: "service-de-mentira",
      FESTCASH_BASE_URL: carteiraUrl,
      FESTPAG_FESTPAY_LINK_SECRET: SEGREDO,
    },
    stdout: "null",
    stderr: "null",
  }).spawn();
  for (let i = 0; i < 100; i++) {
    try {
      const c = await Deno.connect({ hostname: "127.0.0.1", port: 8000 });
      c.close();
      return filho;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  filho.kill();
  throw new Error("a edge não subiu na porta 8000");
}

async function apagar(auth = "Bearer token-de-mentira"): Promise<{ status: number; corpo: Record<string, unknown> }> {
  pedidos.length = 0;
  corposDaCarteira.length = 0;
  const resp = await fetch(EDGE, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/json" },
    // O corpo tenta apontar para outra pessoa: a edge tem de ignorar.
    body: JSON.stringify({ user_id: "outra-pessoa", cpf: "11144477735" }),
  });
  return { status: resp.status, corpo: await resp.json() };
}

function nadaMudou() {
  for (const r of MUDAM) assert(!rotas().includes(r), `não devia ter pedido ${r}; pediu: ${rotas().join(" | ")}`);
}

const COM_FACIAL: Perfil = { cpf: CPF, facial_photo_path: `${UID}.jpg` };
const carteiraOk = () => Response.json({ ok: true, carteira: true, rostos_apagados: 1, registrado: true });

async function comEdge(carteiraUrl: string, corpo: () => Promise<void>) {
  const edge = await subirEdge(carteiraUrl);
  try {
    await corpo();
  } finally {
    edge.kill();
    await edge.status;
  }
}

Deno.test({
  name: "apagar a minha facial pelo perfil (OS-482)",
  sanitizeResources: false,
  sanitizeOps: false,
  fn: async (t) => {
    const supa = supabaseDeMentira();
    const carteira = carteiraDeMentira();
    const URL_CARTEIRA = `http://127.0.0.1:${PORTA_CARTEIRA}`;
    try {
      await t.step("sem login: 401 e nada pedido ao banco", async () => {
        cena = { perfil: COM_FACIAL, carteira: carteiraOk };
        await comEdge(URL_CARTEIRA, async () => {
          const r = await apagar("");
          assertEquals(r.status, 401);
          nadaMudou();
        });
      });

      await t.step("caminho feliz: perfil, assinatura, falhas, foto, marca e auditoria, nessa ordem, tudo do dono do token, e a carteira NÃO é chamada", async () => {
        cena = { perfil: COM_FACIAL, carteira: carteiraOk };
        await comEdge(URL_CARTEIRA, async () => {
          const r = await apagar();
          assertEquals(r.status, 200);
          assertEquals(r.corpo.ok, true);
          assertEquals(corposDaCarteira.length, 0);
          assert(!rotas().some((x) => x.startsWith("CARTEIRA")), `chamou a carteira: ${rotas().join(" | ")}`);
          // a ordem: o lado seguro primeiro
          const pos = MUDAM.map((m) => rotas().indexOf(m));
          for (let i = 1; i < pos.length; i++) assert(pos[i] > pos[i - 1], `${MUDAM[i]} fora de ordem: ${rotas().join(" | ")}`);
          const p = pedido("PATCH /rest/v1/profiles")!;
          assertEquals(p.corpo, { facial_photo_path: null, facial_consent_at: null, facial_synced_at: null });
          assertEquals(new URLSearchParams(p.busca).get("id"), `eq.${UID}`);
          for (const tab of ["facial_descriptors", "facial_descriptor_falhas"]) {
            assertEquals(new URLSearchParams(pedido(`DELETE /rest/v1/${tab}`)!.busca).get("profile_id"), `eq.${UID}`);
          }
          assertEquals(pedido("DELETE /storage/v1/object/facial-photos")?.corpo, { prefixes: [`${UID}.jpg`] });
          // a marca de finalidade sai (null apaga a chave no Auth); nada mais vai no corpo
          assertEquals(pedido(`PUT /auth/v1/admin/users/${UID}`)?.corpo, {
            app_metadata: { facial_finalidade: null, facial_pagamento_autorizado_em: null },
          });
          const a = pedido("POST /rest/v1/audit_logs")!.corpo as Record<string, unknown>;
          assertEquals(a.action, "facial_deleted_by_owner");
          assertEquals(a.target_id, UID);
          assertEquals((a.metadata as Record<string, unknown>).carteira, "nao_tocada");
          // nunca mexe em pedido, ingresso nem login
          for (const r2 of rotas()) {
            assert(!r2.includes("/orders") && !r2.includes("/tickets") && !r2.startsWith("DELETE /auth"), `pediu ${r2}`);
          }
        });
      });

      await t.step("o corpo tentando apontar outra pessoa é ignorado; caminho de foto de outra pessoa no perfil também", async () => {
        cena = { perfil: { cpf: CPF, facial_photo_path: "outra-pessoa.jpg" }, carteira: carteiraOk };
        await comEdge(URL_CARTEIRA, async () => {
          const r = await apagar();
          assertEquals(r.status, 200);
          assertEquals(pedido("DELETE /storage/v1/object/facial-photos")?.corpo, { prefixes: [`${UID}.jpg`] });
          assertEquals(new URLSearchParams(pedido("PATCH /rest/v1/profiles")!.busca).get("id"), `eq.${UID}`);
        });
      });

      await t.step("perfil falha: 500 e nada mais foi mexido", async () => {
        cena = { perfil: COM_FACIAL, carteira: carteiraOk, falhar: "PATCH /rest/v1/profiles" };
        await comEdge(URL_CARTEIRA, async () => {
          const r = await apagar();
          assertEquals(r.status, 500);
          for (const m of MUDAM.slice(1)) assert(!rotas().includes(m), `não devia ter pedido ${m}`);
        });
      });

      await t.step("assinatura falha: 500, foto e auditoria ainda não; repetir depois passa por tudo", async () => {
        cena = { perfil: COM_FACIAL, carteira: carteiraOk, falhar: "DELETE /rest/v1/facial_descriptors" };
        await comEdge(URL_CARTEIRA, async () => {
          const r = await apagar();
          assertEquals(r.status, 500);
          assert(!rotas().includes("DELETE /storage/v1/object/facial-photos"));
          assert(!rotas().includes("POST /rest/v1/audit_logs"));
          // segunda chamada, já sem foto no perfil (o passo 1 tinha gravado)
          cena = { perfil: { cpf: CPF, facial_photo_path: null }, carteira: carteiraOk };
          const r2 = await apagar();
          assertEquals(r2.status, 200);
          for (const m of MUDAM) assert(rotas().includes(m), `faltou ${m} na repetição`);
          assertEquals(pedido("DELETE /storage/v1/object/facial-photos")?.corpo, { prefixes: [`${UID}.jpg`] });
        });
      });

      await t.step("foto do cofre falha: 500 sem auditoria, o perfil já não aponta para ela", async () => {
        cena = { perfil: COM_FACIAL, carteira: carteiraOk, falhar: "DELETE /storage/v1/object/facial-photos" };
        await comEdge(URL_CARTEIRA, async () => {
          const r = await apagar();
          assertEquals(r.status, 500);
          assert(rotas().includes("PATCH /rest/v1/profiles"));
          assert(!rotas().includes("POST /rest/v1/audit_logs"));
        });
      });

      await t.step("marca de finalidade falha: a facial já saiu, responde ok mesmo assim", async () => {
        cena = { perfil: COM_FACIAL, carteira: carteiraOk, falhar: `PUT /auth/v1/admin/users/${UID}` };
        await comEdge(URL_CARTEIRA, async () => {
          const r = await apagar();
          assertEquals(r.status, 200);
          assert(rotas().includes("POST /rest/v1/audit_logs"));
        });
      });
    } finally {
      await supa.shutdown();
      await carteira.shutdown();
    }
  },
});
