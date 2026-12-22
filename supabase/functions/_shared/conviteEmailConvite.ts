// E-mail do CONVITE (OS-540, Rio Bossa Nossa). Funções puras: recebem os dados e devolvem
// assunto e HTML. Nada aqui fala com banco, rede ou relógio.
//
// Visual do festival: fundo escuro, dourado e areia, e o convite num cartão claro com moldura
// dourada (cara de convite impresso), com a arte entrando como imagem por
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
/** Endereço que pode ir dentro de url('...') num style: sem barra invertida, aspas, parênteses nem espaço. */
const ARTE_DE_FUNDO_OK = /^https:\/\/[A-Za-z0-9._~:/?#@!$&*+,;=%-]+$/;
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

/**
 * Topo comum aos dois e-mails: patrocinador e logo (ou o nome). A arte da campanha é a
 * mesma que a página usa de FUNDO, então aqui ela também fica atrás da logo, num painel
 * de cantos redondos. Até 22/12 ela entrava como imagem solta embaixo da logo e virava
 * uma faixa apagada sem nada em cima (o Gabriel viu no primeiro convite de teste).
 * Programa de e-mail que não desenha imagem de fundo (Outlook de computador) mostra o
 * painel na cor de fundo da campanha, com a logo por cima: continua legível.
 */
export function topoDoFestival(campanha: VisualDaCampanha, ouro: string, areia: string): string {
  const logo = urlSegura(campanha.logo_url);
  // A arte entra dentro de um `style` (url('...')), onde barra invertida, aspas e parênteses
  // quebram o CSS. Só passa endereço com letras comuns de URL; o `&` segue valendo e sai
  // escapado. Arte fora disso = e-mail sem arte, nunca CSS quebrado.
  const arteCrua = urlSegura(campanha.arte_url);
  const arte = ARTE_DE_FUNDO_OK.test(arteCrua) ? esc(arteCrua) : "";
  const nome = esc(campanha.nome);
  const fundo = cor(campanha.cor_fundo, FUNDO);
  const patrocinador = String(campanha.patrocinador ?? "").trim();
  const marca = logo
    ? `<img src="${logo}" alt="${nome}" width="220" style="display:inline-block;width:220px;max-width:70%;height:auto;border:0;outline:none;" />`
    : `<span style="font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:36px;color:${ouro};">${nome}</span>`;
  if (!arte) {
    return `
          ${patrocinador ? `<tr><td align="center" style="padding:28px 24px 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${areia};">${esc(patrocinador)}</td></tr>` : ""}
          <tr><td align="center" style="padding:${patrocinador ? "14px" : "28px"} 24px 0 24px;">
            ${marca}
          </td></tr>
          `;
  }
  return `
          <tr><td style="padding:12px 0 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${fundo}" background="${arte}" style="background-color:${fundo};background-image:url('${arte}');background-position:center center;background-size:cover;background-repeat:no-repeat;border-radius:18px;">
              ${patrocinador ? `<tr><td align="center" style="padding:32px 24px 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:${CLARO};">${esc(patrocinador)}</td></tr>` : ""}
              <tr><td align="center" style="padding:${patrocinador ? "14px" : "36px"} 24px 36px 24px;">
                ${marca}
              </td></tr>
            </table>
          </td></tr>`;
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

const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Tinta do cartão claro do convite: o escuro do texto e o areia que se lê sobre o creme. */
const TINTA = "#16222D";
const AREIA_ESCURA = "#75603F";
const CARTAO = "#FAF7F0";

/**
 * Os dias do convite como blocos ("SEX · 22 · JAN"), lado a lado. Até 4 dias; com mais
 * que isso (ou data fora do formato) devolve vazio e o e-mail usa a frase por extenso.
 * O dia da semana sai da própria data (conta pura, sem relógio).
 */
export function blocosDosDias(datas: string[], ouro: string): string {
  const validas = [...new Set(datas.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  if (validas.length === 0 || validas.length > 4) return "";
  const celulas = validas.map((d, i) => {
    const ano = Number(d.slice(0, 4));
    const mes = Number(d.slice(5, 7));
    const dia = Number(d.slice(8, 10));
    const semana = DIAS_CURTOS[new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()] ?? "";
    return `<td align="center" valign="top" style="padding:2px 18px;${i > 0 ? `border-left:1px solid ${ouro};` : ""}">
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;letter-spacing:3px;text-transform:uppercase;color:${AREIA_ESCURA};">${esc(semana)}</div>
                      <div style="font-family:Georgia,'Times New Roman',serif;font-size:34px;line-height:40px;color:${TINTA};">${dia}</div>
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:16px;letter-spacing:3px;text-transform:uppercase;color:${AREIA_ESCURA};">${esc(MESES_CURTOS[mes - 1] ?? "")}</div>
                    </td>`;
  });
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
                    ${celulas.join("\n                    ")}
                  </tr></table>`;
}

/** Um passo do "como vai ser": número dourado e duas linhas de texto. */
function passo(n: number, titulo: string, texto: string, ouro: string, areia: string): string {
  return `<tr>
                <td valign="top" width="44" style="padding:0 0 18px 0;">
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                    <td align="center" valign="middle" width="30" height="30" style="width:30px;height:30px;border:1px solid ${ouro};border-radius:999px;font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:30px;color:${ouro};">${n}</td>
                  </tr></table>
                </td>
                <td valign="top" style="padding:0 0 18px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:${areia};">
                  <strong style="display:block;font-size:15px;line-height:22px;color:${CLARO};font-weight:bold;">${titulo}</strong>
                  ${texto}
                </td>
              </tr>`;
}

/**
 * O e-mail do convite, com cara de convite impresso: a arte do festival em cima e um
 * cartão claro com moldura dourada, o nome da pessoa, os dias, o botão e o link.
 * Tabelas e estilo na própria linha, para abrir igual no Gmail e no Outlook.
 */
export function htmlConvite(o: DadosDoConvite): string {
  const ouro = cor(o.campanha.cor_primaria, OURO);
  const fundo = cor(o.campanha.cor_fundo, FUNDO);
  const areia = cor(o.campanha.cor_apoio, AREIA);
  const nomeInteiro = esc(String(o.nomeDoConvidado ?? "").trim().replace(/\s+/g, " "));
  const festival = esc(nomeNaFrase(o.campanha, o.textos));
  const quandoProprio = String(o.textos?.quando ?? "").trim();
  const blocos = quandoProprio ? "" : blocosDosDias(o.datas, ouro);
  const quando = quandoProprio || (blocos ? "" : quandoDasDatas(o.datas));
  const local = String(o.campanha.local ?? "").trim();
  const url = urlSegura(o.url);

  const fio = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td width="44" height="2" bgcolor="${ouro}" style="width:44px;height:2px;background-color:${ouro};font-size:0;line-height:0;">&nbsp;</td></tr></table>`;

  const miolo = `${topoDoFestival(o.campanha, ouro, areia)}
          <tr><td style="padding:22px 0 0 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CARTAO}" style="background-color:${CARTAO};border-radius:18px;">
              <tr><td style="padding:10px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${ouro};border-radius:12px;">
                  <tr><td align="center" style="padding:34px 22px 0 22px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;letter-spacing:7px;text-transform:uppercase;color:${AREIA_ESCURA};">Convite</td></tr>
                  <tr><td align="center" style="padding:14px 22px 0 22px;">${fio}</td></tr>
                  ${nomeInteiro ? `<tr><td align="center" style="padding:22px 22px 0 22px;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:32px;line-height:40px;color:${TINTA};">${nomeInteiro}</td></tr>` : ""}
                  <tr><td align="center" style="padding:${nomeInteiro ? "10px" : "22px"} 26px 0 26px;font-family:Georgia,'Times New Roman',serif;font-size:18px;line-height:27px;color:${TINTA};">
                    ${nomeInteiro ? "temos" : "Temos"} o prazer de convidar você para <strong style="font-weight:bold;">${festival}</strong>.
                  </td></tr>
                  ${blocos ? `<tr><td align="center" style="padding:26px 10px 0 10px;">
                  ${blocos}
                  </td></tr>` : ""}
                  ${quando ? `<tr><td align="center" style="padding:24px 22px 0 22px;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:28px;color:${TINTA};">${esc(quando)}</td></tr>` : ""}
                  ${local ? `<tr><td align="center" style="padding:14px 22px 0 22px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:${AREIA_ESCURA};">${esc(local)}</td></tr>` : ""}
                  <tr><td align="center" style="padding:30px 18px 0 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                      <td align="center" bgcolor="${fundo}" style="background-color:${fundo};border-radius:999px;">
                        <a href="${url}" target="_blank" style="display:inline-block;padding:17px 40px;font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:22px;font-weight:bold;color:${ouro};text-decoration:none;border-radius:999px;">Confirmar presença</a>
                      </td>
                    </tr></table>
                  </td></tr>
                  <tr><td align="center" style="padding:18px 22px 32px 22px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:19px;color:${AREIA_ESCURA};word-break:break-all;">
                    Ou abra pelo link:<br /><a href="${url}" target="_blank" style="color:${TINTA};text-decoration:underline;">${esc(url)}</a>
                  </td></tr>
                </table>
              </td></tr>
            </table>
          </td></tr>
          <tr><td align="center" style="padding:34px 24px 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;letter-spacing:5px;text-transform:uppercase;color:${ouro};">Como vai ser</td></tr>
          <tr><td style="padding:22px 28px 0 28px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              ${passo(1, "Confirme a sua presença", "Toque no botão e informe nome, e-mail e celular.", ouro, areia)}
              ${passo(2, "Cadastre a sua facial, se quiser", "É opcional e só acontece com a sua autorização.", ouro, areia)}
              ${passo(3, "No dia, é só chegar", "Com a facial, você entra olhando para o totem. O seu ingresso também leva um QR Code, como segunda opção de entrada.", ouro, areia)}
            </table>
          </td></tr>
          <tr><td align="center" style="padding:8px 32px 0 32px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:${areia};">
            Este convite é pessoal e vale para uma pessoa.<br />Se não puder ir, avise pelo mesmo link.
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
