// O envio dos e-mails do convite (OS-540): monta com as funções puras de
// `conviteEmailConvite.ts` e `conviteEmailIngresso.ts`, manda pelo Resend e anda a linha em
// `convite_envios`. Usado pelas duas edges: `convite` (o ingresso, na confirmação) e
// `convite-admin` (o convite e os reenvios).
//
// ⚠️ Mora em `_shared/` de propósito (22/12/2026): o deploy empacota só a pasta da própria
// função e a `_shared/`. Quando estes três arquivos moravam em `convite/`, a `convite-admin`
// não subiu ("Module not found"). Uma edge nunca importa arquivo da pasta de outra edge.
// Mudou qualquer um dos três: redeploy das DUAS edges, pelo nome.
//
// Regras:
//   • O registro é `convite_envios`, NUNCA `order_email_notifications` (o vigia do e-mail
//     lê a outra e daria alarme falso; o convite sai antes de existir pedido).
//   • Remetente: o NOME é o do festival; o endereço é o do domínio já verificado no Resend
//     (`naoresponda@festpag.com.br`), então não há obra de DNS.
//   • O QR Code é gerado aqui dentro e vai como anexo embutido. Nunca por serviço de fora.
//   • Nada aqui lança, e nenhum log leva nome, e-mail, celular ou token.
import { assuntoConvite, htmlConvite, type TextosDaCampanha, type VisualDaCampanha } from "./conviteEmailConvite.ts";
import { assuntoIngresso, htmlIngresso } from "./conviteEmailIngresso.ts";

/** O que a função do banco `convite_ver` devolve quando acha o convidado. */
export interface Visao {
  ok: true;
  aberto: boolean;
  campanha: VisualDaCampanha;
  lista: { tipo: string; marca_dias: boolean; acompanhantes: number };
  convidado: { nome: string; email: string | null; celular: string | null; situacao: string };
  eventos: Array<{ id: string; titulo: string; data: string; hora: string | null; local: string | null }>;
  facial: { cadastrada: boolean };
  codigo_entrada?: string;
  qr?: string;
  ingressos: Array<{ evento_id: string; titulo: string; data: string; hora: string | null; local: string | null; codigo: string }>;
  _interno: {
    convidado_id: string;
    lista_id: string;
    campanha_id: string;
    token: string;
    textos: TextosDaCampanha | null;
    remetente_nome: string | null;
    responder_para: string | null;
  };
}

const log = (event: string, data?: unknown) => {
  try {
    console.log(JSON.stringify({ scope: "convite_correio", event, data: data ?? null }));
  } catch {
    console.log(`[convite_correio] ${event}`);
  }
};

const baseDoSite = () => (Deno.env.get("SITE_PUBLIC_URL") || "https://festpag.digital").replace(/\/+$/, "");

/** O link pessoal do convidado. */
export const linkDoConvite = (token: string) => `${baseDoSite()}/convite/${token}`;

/** "Rio Bossa Nossa <naoresponda@festpag.com.br>": só o nome muda. */
export function remetente(nome: unknown): string {
  const limpo = String(nome ?? "").replace(/[<>"\r\n,;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  return `${limpo || "FestPag"} <naoresponda@festpag.com.br>`;
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

interface Mensagem {
  de: string;
  para: string;
  responderPara: string | null;
  assunto: string;
  html: string;
  anexos?: Array<{ filename: string; content: string; contentId: string; contentType: string }>;
}

/** Manda e grava o resultado na linha do envio. Devolve se saiu. */
async function mandar(admin: any, envioId: string | null, msg: Mensagem | null, erroAntes?: string): Promise<boolean> {
  let erro: string | null = erroAntes ?? null;
  let resendId: string | null = null;
  if (!erro && msg) {
    try {
      const chave = Deno.env.get("RESEND_API_KEY");
      if (!chave) {
        erro = "resend_nao_configurado";
      } else if (!EMAIL_OK.test(msg.para)) {
        erro = "email_invalido";
      } else {
        // resend 6.17.0 pelo npm: é a versão que põe o anexo embutido (contentId) no e-mail.
        const Resend = (await import("npm:resend@6.17.0")).Resend;
        const { data, error } = await new Resend(chave).emails.send({
          from: msg.de,
          to: [msg.para],
          subject: msg.assunto,
          html: msg.html,
          ...(msg.responderPara && EMAIL_OK.test(msg.responderPara) ? { replyTo: msg.responderPara } : {}),
          ...(msg.anexos && msg.anexos.length > 0 ? { attachments: msg.anexos } : {}),
        });
        if (error) {
          erro = String((error as { message?: string })?.message ?? error ?? "resend_error").slice(0, 500);
        } else {
          resendId = (data as { id?: string } | null)?.id ?? null;
        }
      }
    } catch (e) {
      erro = String((e as { message?: string })?.message ?? e ?? "erro").slice(0, 500);
    }
  }

  if (envioId) {
    try {
      await admin
        .from("convite_envios")
        .update(erro
          ? { situacao: "falhou", erro }
          : { situacao: "enviado", resend_id: resendId, enviado_em: new Date().toISOString() })
        .eq("id", envioId)
        .eq("situacao", "enviando");
    } catch (_) { /* o e-mail já saiu ou já falhou; o registro não derruba nada */ }
  }
  // O texto do erro do Resend pode citar o endereço: fica só na tabela fechada, não no log.
  log(erro ? "falhou" : "enviado", { envio_id: envioId });
  return !erro;
}

/** O e-mail do convite, com o link pessoal. */
export async function enviarConvite(admin: any, envioId: string | null, v: Visao): Promise<boolean> {
  const destino = String(v.convidado.email ?? "").trim().toLowerCase();
  const dados = {
    campanha: v.campanha,
    textos: v._interno.textos,
    nomeDoConvidado: v.convidado.nome,
    datas: v.eventos.map((e) => e.data),
    url: linkDoConvite(v._interno.token),
  };
  return await mandar(admin, envioId, {
    de: remetente(v._interno.remetente_nome ?? v.campanha.nome),
    para: destino,
    responderPara: v._interno.responder_para,
    assunto: assuntoConvite(dados),
    html: htmlConvite(dados),
  });
}

/** O e-mail do ingresso, com o QR Code embutido. Só para quem já confirmou. */
export async function enviarIngresso(admin: any, envioId: string | null, v: Visao): Promise<boolean> {
  const destino = String(v.convidado.email ?? "").trim().toLowerCase();
  const textoDoQr = String(v.qr ?? "");
  if (v.convidado.situacao !== "confirmado" || !textoDoQr || v.ingressos.length === 0) {
    return await mandar(admin, envioId, null, "sem_ingresso");
  }

  let base64 = "";
  try {
    // Mesmo jeito do e-mail de pedido: `qrcode` pelo npm, PNG puro, sem serviço de fora.
    const QRCode: any = (await import("npm:qrcode@1.5.4")).default;
    const dataUrl: string = await QRCode.toDataURL(textoDoQr, { width: 440, margin: 1, errorCorrectionLevel: "M" });
    base64 = dataUrl.split(",")[1] ?? "";
  } catch (_) {
    base64 = "";
  }
  // Sem QR o e-mail não sai: a pessoa tem o ingresso na tela, e a casa reenvia.
  if (!base64) return await mandar(admin, envioId, null, "qr_falhou");

  const contentId = "qr-do-convite";
  const dados = {
    campanha: v.campanha,
    textos: v._interno.textos,
    nomeDoConvidado: v.convidado.nome,
    ingressos: v.ingressos,
    facialCadastrada: v.facial.cadastrada === true,
    qrSrc: `cid:${contentId}`,
    url: linkDoConvite(v._interno.token),
  };
  return await mandar(admin, envioId, {
    de: remetente(v._interno.remetente_nome ?? v.campanha.nome),
    para: destino,
    responderPara: v._interno.responder_para,
    assunto: assuntoIngresso(dados),
    html: htmlIngresso(dados),
    anexos: [{ filename: "qr-code.png", content: base64, contentId, contentType: "image/png" }],
  });
}
