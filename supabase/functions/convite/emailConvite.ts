// E-mail do CONVITE (OS-540, Rio Bossa Nossa). Funções puras: recebem os dados e devolvem
// assunto e HTML. Nada aqui fala com banco, rede ou relógio.
//
// Visual do festival: fundo escuro, dourado e areia, com a arte entrando como imagem por
// endereço (vem da campanha; trocar a arte não pede publicação). Tem texto de verdade
// junto da imagem: e-mail só de imagem cai mais em spam.
//
// Regras de texto (tudo aqui o convidado lê): sem travessão, "facial" e nunca "rosto",
// nunca "CPF", "senha" ou "criar conta", nenhum número sem medição, e o QR Code sempre
// como segunda opção de entrada.

export interface VisualDaCampanha {
  nome: string;
  arte_url?: string | null;
  logo_url?: string | null;
  cor_primaria?: string | null;
  cor_fundo?: string | null;
  cor_apoio?: string | null;
  patrocinador?: string | null;
  local?: string | null;
}

/** Textos que mudam por festival (coluna `convite_campanhas.textos`). Tudo opcional. */
export interface TextosDaCampanha {
  /** O nome com o artigo, para as frases: "o Rio Bossa Nossa". Sem ele, usa o nome puro. */
  nome_com_artigo?: string | null;
  assunto_convite?: string | null;
  assunto_ingresso?: string | null;
  /** Se preenchido, vale no lugar das datas dos eventos da lista. */
  quando?: string | null;
}

export interface DadosDoConvite {
  campanha: VisualDaCampanha;
  textos?: TextosDaCampanha | null;
  nomeDoConvidado: string;
  /** Datas dos eventos da lista, 'aaaa-mm-dd'. */
  datas: string[];
  /** O link pessoal: https://.../convite/<token>. */
  url: string;
}

export const OURO = "#E8C235";
export const AREIA = "#A89073";
export const FUNDO = "#0E1A24";
export const CLARO = "#F4EDE1";

const COR_OK = /^#[0-9a-fA-F]{6}$/;
const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export const esc = (t: unknown): string =>
  String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export const cor = (valor: unknown, padrao: string): string =>
  typeof valor === "string" && COR_OK.test(valor.trim()) ? valor.trim() : padrao;

/** Só endereço https entra no e-mail (imagem e link). Qualquer outra coisa vira vazio. */
export function urlSegura(valor: unknown): string {
  if (typeof valor !== "string") return "";
  const v = valor.trim();
  if (!/^https:\/\/[^\s"'<>]+$/i.test(v)) return "";
  return v;
}

export function primeiroNome(nome: unknown): string {
  return String(nome ?? "").trim().split(/\s+/)[0] ?? "";
}

/** "o Rio Bossa Nossa" quando a campanha diz o artigo; senão o nome puro. */
export function nomeNaFrase(campanha: VisualDaCampanha, textos?: TextosDaCampanha | null): string {
  const comArtigo = String(textos?.nome_com_artigo ?? "").trim();
  return comArtigo || campanha.nome;
}

/**
 * As datas por extenso, juntando os dias do mesmo mês:
 * ['2027-01-22','2027-01-23','2027-01-24'] → "22, 23 e 24 de janeiro de 2027".
 */
export function quandoDasDatas(datas: string[]): string {
  const validas = [...new Set(datas.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  if (validas.length === 0) return "";
  const grupos = new Map<string, number[]>();
  for (const d of validas) {
    const chave = d.slice(0, 7);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave)!.push(Number(d.slice(8, 10)));
  }
  const juntar = (itens: string[]) =>
    itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
  const partes: string[] = [];
  for (const [chave, dias] of grupos) {
    const ano = chave.slice(0, 4);
    const mes = MESES[Number(chave.slice(5, 7)) - 1] ?? "";
    partes.push(`${juntar(dias.map(String))} de ${mes} de ${ano}`);
  }
  return juntar(partes);
}

/** "22/01" a partir de 'aaaa-mm-dd'. */
export function diaMes(data: unknown): string {
  const d = String(data ?? "");
  return /^\d{4}-\d{2}-\d{2}/.test(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "";
}

export function assuntoConvite(o: { campanha: VisualDaCampanha; textos?: TextosDaCampanha | null }): string {
  const proprio = String(o.textos?.assunto_convite ?? "").trim();
  return proprio || `Seu convite para ${nomeNaFrase(o.campanha, o.textos)}`;
}

/** Topo comum aos dois e-mails: patrocinador, logo (ou o nome) e a arte. */
export function topoDoFestival(campanha: VisualDaCampanha, ouro: string, areia: string): string {
  const logo = urlSegura(campanha.logo_url);
  const arte = urlSegura(campanha.arte_url);
  const nome = esc(campanha.nome);
  const patrocinador = String(campanha.patrocinador ?? "").trim();
  return `
          ${patrocinador ? `<tr><td align="center" style="padding:28px 24px 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${areia};">${esc(patrocinador)}</td></tr>` : ""}
          <tr><td align="center" style="padding:${patrocinador ? "14px" : "28px"} 24px 0 24px;">
            ${logo
              ? `<img src="${logo}" alt="${nome}" width="220" style="display:inline-block;width:220px;max-width:70%;height:auto;border:0;outline:none;" />`
              : `<span style="font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:36px;color:${ouro};">${nome}</span>`}
          </td></tr>
          ${arte ? `<tr><td style="padding:24px 0 0 0;"><img src="${arte}" alt="${nome}" width="600" style="display:block;width:100%;max-width:600px;height:auto;border:0;outline:none;" /></td></tr>` : ""}`;
}

/** Moldura comum: fundo escuro, cartão de 600 px e o rodapé da FestPag. */
export function moldura(o: { titulo: string; previa: string; fundo: string; areia: string; miolo: string; rodape: string }): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<meta name="supported-color-schemes" content="dark" />
<title>${esc(o.titulo)}</title>
</head>
<body style="margin:0;padding:0;background-color:${o.fundo};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${o.fundo};">${esc(o.previa)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${o.fundo}" style="background-color:${o.fundo};">
    <tr><td align="center" style="padding:0 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
${o.miolo}
          <tr><td style="padding:32px 24px 0 24px;"><div style="border-top:1px solid ${o.areia};opacity:0.35;font-size:0;line-height:0;">&nbsp;</div></td></tr>
          <tr><td align="center" style="padding:20px 28px 36px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${o.areia};">
            ${o.rodape}
          </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function htmlConvite(o: DadosDoConvite): string {
  const ouro = cor(o.campanha.cor_primaria, OURO);
  const fundo = cor(o.campanha.cor_fundo, FUNDO);
  const areia = cor(o.campanha.cor_apoio, AREIA);
  const nome = esc(primeiroNome(o.nomeDoConvidado));
  const festival = esc(nomeNaFrase(o.campanha, o.textos));
  const quando = String(o.textos?.quando ?? "").trim() || quandoDasDatas(o.datas);
  const local = String(o.campanha.local ?? "").trim();
  const url = urlSegura(o.url);

  const miolo = `${topoDoFestival(o.campanha, ouro, areia)}
          <tr><td align="center" style="padding:34px 24px 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:6px;text-transform:uppercase;color:${ouro};">Convite</td></tr>
          <tr><td align="center" style="padding:16px 28px 0 28px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:34px;color:${CLARO};">
            ${nome ? `${nome}, temos` : "Temos"} o prazer de convidar você para ${festival}.
          </td></tr>
          ${quando || local ? `<tr><td align="center" style="padding:18px 28px 0 28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:22px;color:${areia};">
            ${quando ? `<strong style="color:${CLARO};font-weight:bold;">${esc(quando)}</strong>` : ""}${quando && local ? "<br />" : ""}${esc(local)}
          </td></tr>` : ""}
          <tr><td align="center" style="padding:24px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;color:${CLARO};">
            Para confirmar a sua presença, toque no botão abaixo e informe nome, e-mail e celular.
          </td></tr>
          <tr><td align="center" style="padding:28px 24px 0 24px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
              <td align="center" bgcolor="${ouro}" style="background-color:${ouro};border-radius:999px;">
                <a href="${url}" target="_blank" style="display:inline-block;padding:16px 38px;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:${fundo};text-decoration:none;border-radius:999px;">Confirmar presença</a>
              </td>
            </tr></table>
          </td></tr>
          <tr><td align="center" style="padding:26px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:${areia};">
            Depois de confirmar, você pode cadastrar a sua facial e, no dia, entrar só olhando para o totem. O seu ingresso também leva um QR Code, como segunda opção de entrada.
          </td></tr>
          <tr><td align="center" style="padding:16px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:22px;color:${areia};">
            Este convite é pessoal: o link vale para uma pessoa. Se não puder ir, avise pelo mesmo link.
          </td></tr>
          <tr><td align="center" style="padding:22px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${areia};word-break:break-all;">
            Se o botão não abrir, copie este endereço:<br /><a href="${url}" style="color:${areia};text-decoration:underline;">${esc(url)}</a>
          </td></tr>`;

  return moldura({
    titulo: assuntoConvite(o),
    previa: "Confirme a sua presença em um toque.",
    fundo,
    areia,
    miolo,
    rodape: `Você recebeu este e-mail porque há um convite em seu nome para ${festival}.<br />Credenciamento por FestPag.`,
  });
}
