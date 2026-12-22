// E-mail do INGRESSO do convidado (OS-540, Rio Bossa Nossa). Funções puras: assunto e HTML.
//
// Sai logo depois da confirmação, no visual do festival. Não é o e-mail de pedido da
// FestPag (`_shared/orderConfirmationEmail.ts`), que fala em "Ver meus ingressos" e em
// criar conta: o convidado não tem conta.
//
// O QR Code é sempre a SEGUNDA opção de entrada. A frase "No dia, é só olhar para o totem"
// só aparece para quem já cadastrou a facial; quem ainda não cadastrou é chamado a fazer
// isso pelo próprio link.
//
// Regras de texto: sem travessão, "facial" e nunca "rosto", nunca "CPF", "senha" ou
// "criar conta", nenhum número sem medição.

import {
  AREIA, CLARO, FUNDO, OURO,
  cor, diaMes, esc, moldura, primeiroNome, quandoDasDatas, topoDoFestival, urlSegura,
  type TextosDaCampanha, type VisualDaCampanha,
} from "./conviteEmailConvite.ts";

export interface IngressoDoConvidado {
  titulo: string;
  /** 'aaaa-mm-dd' */
  data: string;
  hora?: string | null;
  local?: string | null;
}

export interface DadosDoIngresso {
  campanha: VisualDaCampanha;
  textos?: TextosDaCampanha | null;
  nomeDoConvidado: string;
  ingressos: IngressoDoConvidado[];
  /** A facial já está cadastrada? Só então vai a frase do totem. */
  facialCadastrada: boolean;
  /** Onde está a imagem do QR Code: `cid:<id>` no e-mail de verdade, ou uma data URL na prévia. */
  qrSrc: string;
  /** O link pessoal: https://.../convite/<token>. */
  url: string;
}

export function assuntoIngresso(o: { campanha: VisualDaCampanha; textos?: TextosDaCampanha | null }): string {
  const proprio = String(o.textos?.assunto_ingresso ?? "").trim();
  return proprio || `Presença confirmada: ${o.campanha.nome}`;
}

/** A imagem do QR só entra por `cid:` (anexo embutido) ou data URL de PNG. Nunca endereço de fora. */
function qrSeguro(valor: string): string {
  const v = String(valor ?? "").trim();
  if (/^cid:[A-Za-z0-9._-]+$/.test(v)) return v;
  if (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  return "";
}

export function htmlIngresso(o: DadosDoIngresso): string {
  const ouro = cor(o.campanha.cor_primaria, OURO);
  const fundo = cor(o.campanha.cor_fundo, FUNDO);
  const areia = cor(o.campanha.cor_apoio, AREIA);
  const nome = esc(primeiroNome(o.nomeDoConvidado));
  const nomeInteiro = esc(String(o.nomeDoConvidado ?? "").trim());
  const quando = String(o.textos?.quando ?? "").trim() || quandoDasDatas(o.ingressos.map((i) => i.data));
  const local = String(o.campanha.local ?? "").trim();
  const url = urlSegura(o.url);
  const qr = qrSeguro(o.qrSrc);

  const dias = o.ingressos.map((i) => {
    const hora = String(i.hora ?? "").slice(0, 5);
    const detalhe = [diaMes(i.data), hora ? `${hora.replace(":", "h")}` : ""].filter(Boolean).join(", ");
    return `<tr><td style="padding:6px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:${CLARO};border-bottom:1px solid rgba(168,144,115,0.25);">
              ${esc(i.titulo)}${detalhe ? `<span style="color:${areia};"> · ${esc(detalhe)}</span>` : ""}
            </td></tr>`;
  }).join("");

  const blocoDaFacial = o.facialCadastrada
    ? `<tr><td align="center" style="padding:24px 28px 0 28px;font-family:Georgia,'Times New Roman',serif;font-size:22px;line-height:30px;color:${ouro};">
            No dia, é só olhar para o totem.
          </td></tr>
          <tr><td align="center" style="padding:10px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:${areia};">
            A sua facial já está cadastrada.
          </td></tr>`
    : `<tr><td align="center" style="padding:24px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:${CLARO};">
            Quer entrar só olhando para o totem? Cadastre a sua facial pelo seu link.
          </td></tr>
          <tr><td align="center" style="padding:18px 24px 0 24px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td align="center" bgcolor="${ouro}" style="background-color:${ouro};border-radius:999px;">
                <a href="${url}" target="_blank" style="display:inline-block;padding:14px 32px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:${fundo};text-decoration:none;border-radius:999px;">Cadastrar minha facial</a>
              </td>
            </tr></table>
          </td></tr>`;

  const miolo = `${topoDoFestival(o.campanha, ouro, areia)}
          <tr><td align="center" style="padding:34px 24px 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:5px;text-transform:uppercase;color:${ouro};">Presença confirmada</td></tr>
          <tr><td align="center" style="padding:16px 28px 0 28px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:34px;color:${CLARO};">
            ${nome ? `${nome}, a sua` : "A sua"} presença está confirmada.
          </td></tr>
          ${quando || local ? `<tr><td align="center" style="padding:18px 28px 0 28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:${areia};">
            ${quando ? `<strong style="color:${CLARO};font-weight:bold;">${esc(quando)}</strong>` : ""}${quando && local ? "<br />" : ""}${esc(local)}
          </td></tr>` : ""}
          ${blocoDaFacial}
          <tr><td align="center" style="padding:34px 24px 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${areia};">Segunda opção de entrada</td></tr>
          <tr><td align="center" style="padding:8px 28px 0 28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:${CLARO};">
            Se preferir, apresente este QR Code no totem.
          </td></tr>
          <tr><td align="center" style="padding:18px 24px 0 24px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:18px;"><tr>
              <td align="center" style="padding:18px 18px 12px 18px;">
                ${qr ? `<img src="${qr}" alt="QR Code do seu ingresso" width="220" height="220" style="display:block;width:220px;height:220px;border:0;outline:none;" />` : ""}
                <div style="padding-top:10px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;font-weight:bold;color:${fundo};">${nomeInteiro}</div>
              </td>
            </tr></table>
          </td></tr>
          ${dias ? `<tr><td align="center" style="padding:24px 32px 0 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:420px;">
              <tr><td style="padding:0 0 6px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${areia};">O seu convite vale para</td></tr>
              ${dias}
            </table>
          </td></tr>` : ""}
          <tr><td align="center" style="padding:24px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:${areia};word-break:break-all;">
            Guarde este e-mail. O seu ingresso também fica no seu link:<br /><a href="${url}" style="color:${areia};text-decoration:underline;">${esc(url)}</a>
          </td></tr>`;

  return moldura({
    titulo: assuntoIngresso(o),
    previa: o.facialCadastrada
      ? "No dia, é só olhar para o totem. O QR Code vai junto, como segunda opção."
      : "A sua presença está confirmada. O seu ingresso está aqui.",
    fundo,
    areia,
    miolo,
    rodape: `Este ingresso é pessoal: vale para ${nomeInteiro || "a pessoa convidada"}.<br />Credenciamento por FestPag.`,
  });
}
