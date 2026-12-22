/*
 * /convite/:token · a página em que o convidado confirma presença (OS-540, etapa 1).
 *
 * Pública, sem login, sem conta: quem diz quem é o convidado é o token do link.
 * A página tem a CARA DO FESTIVAL (arte, logo e cores vêm do servidor, na
 * `campanha`), sem o cabeçalho e o rodapé do site; a FestPag aparece só no pé.
 *
 * O caminho: o convite → os dados (nome, e-mail, celular, os dias quando a lista
 * pede, e o lembrete pelo WhatsApp) → a facial, com o aceite que vem do servidor
 * (ou "seguir sem a facial": a facial nunca é a única porta) → presença
 * confirmada, sempre com o QR Code. Quem volta ao link já confirmado cai direto
 * na última tela. "Não vou poder ir" tem uma confirmação curta antes de gravar, e
 * quem avisou que não vai pode voltar atrás pelo mesmo link (decisão do dono, 21/12).
 * Quem confirmou e ficou sem ingresso vivo vê "Presença cancelada": a página nunca
 * mostra "Presença confirmada" nem QR Code sem ingresso.
 *
 * Celular e computador têm layout próprio (regra de 18/12/2026): no celular, uma
 * coluna com a arte no topo (inteira no convite, enxuta nos outros passos); no
 * computador, a arte e o festival ficam parados à esquerda e o passo da vez anda
 * à direita.
 *
 * Cor: nenhuma cor escrita fora de `TOKENS` (as do festival chegam do servidor e
 * têm reserva aqui). As variáveis de cor do site (`--primary` etc.) são trocadas
 * só dentro desta página, para os componentes de sempre (botão, campo, caixa de
 * marcar) saírem na cor do festival sem ninguém mexer neles.
 *
 * Texto: português simples, sem travessão; "facial", nunca outra palavra (só a
 * instrução de gesto da câmera diz "rosto"); nada de documento, senha ou conta.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { QRCodeSVG } from 'qrcode.react';
import { CalendarDays, Check, Loader2, ScanFace } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import AceiteFacialConvidado from '@/components/convite/AceiteFacialConvidado';
import {
  MENSAGEM_DA_FACIAL,
  MENSAGEM_DO_ERRO,
  MENSAGEM_EMAIL_JA_CONFIRMADO,
  celularFormatado,
  conviteConfirmar,
  conviteFacial,
  conviteInfo,
  conviteRecusar,
  corEscura,
  corValida,
  dataPorExtenso,
  hexParaHsl,
  horaCurta,
  numerosDoCelular,
  partesDaData,
  resumoDasDatas,
  semIngressoVivo,
  type CampanhaDoConvite,
  type CampoDoConvite,
  type CodigoDeErroDoConvite,
  type ErroDoConvite,
  type EventoDoConvite,
  type InfoDoConvite,
  type IngressoDoConvite,
  type MotivoDaFacial,
} from '@/lib/convite';

type Passo = 'abrindo' | 'convite' | 'dados' | 'facial' | 'confirmado' | 'cancelada' | 'recusar' | 'nao_vai' | 'fora' | 'falha';
// 'cancelada' = a pessoa tinha confirmado e ficou sem ingresso vivo: nunca "Presença confirmada" nem QR Code.
// 'fora' = o link não serve mais (inválido ou encerrado). Com a campanha (encerrado), a tela mantém a cara do festival.

/** As cores da página. As duas do festival vêm do servidor; estas são a reserva. */
const TOKENS = {
  ouro: '#E8C235',
  fundo: '#0E1A24',
  creme: '#FBF8F2',
  papel: '#FFFFFF',
  areia: '#A89073',
  areiaEscura: '#6B5A43',
  linha: '#E7DDCB',
  texto: '#4D5560',
  verde: '#1E7F4F',
  erro: '#B3261E',
} as const;

const FONTE_SERIFA = 'https://fonts.googleapis.com/css2?family=Lora:ital,wght@1,500&display=swap';

const ETAPAS = ['Seus dados', 'Sua facial', 'Pronto'] as const;
// No celular, os passos compridos ficam com a arte em faixa; os curtos, com a arte inteira.
const ARTE_ENXUTA: Passo[] = ['dados', 'facial', 'confirmado'];
const ETAPA_DO_PASSO: Partial<Record<Passo, number>> = { dados: 0, facial: 1, confirmado: 2 };

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const primeiroNome = (nome: string) => (nome || '').trim().split(/\s+/)[0] || '';

const CV_CSS = `
.cv{position:relative;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;background:var(--cv-creme);color:var(--cv-tinta);font-family:var(--cv-corpo);-webkit-font-smoothing:antialiased}
.cv *,.cv *::before,.cv *::after{box-sizing:border-box}
.cv h1,.cv h2,.cv h3,.cv p,.cv ul,.cv ol{margin:0;padding:0}

/* ---------- a arte do festival ---------- */
.cv .cv-arte{position:relative;isolation:isolate;overflow:hidden;flex:none;background:var(--cv-fundo);color:var(--cv-papel);display:flex;flex-direction:column;align-items:center;text-align:center;padding:calc(env(safe-area-inset-top) + 22px) 24px 58px}
.cv .cv-arte-img{position:absolute;inset:0;z-index:-3;width:100%;height:100%;max-width:none;object-fit:cover}
.cv .cv-arte-veu{position:absolute;inset:0;z-index:-2;background:var(--cv-fundo);opacity:.5}
.cv .cv-arte-base{position:absolute;inset:auto 0 0 0;height:55%;z-index:-1;background:linear-gradient(180deg,transparent,var(--cv-fundo))}
.cv .cv-raios{position:absolute;z-index:-1;right:-120px;bottom:-90px;width:420px;height:420px;color:var(--cv-ouro);opacity:.16}
.cv .cv-patrocinador{font-size:11px;font-weight:600;line-height:1.3;letter-spacing:.32em;padding-left:.32em;text-transform:uppercase;color:var(--cv-ouro)}
.cv .cv-arte-meio{display:flex;flex-direction:column;align-items:center}
.cv .cv-logo{display:block;width:min(58vw,222px);height:auto;margin-top:16px}
.cv .cv-nome{font-family:var(--cv-titulo);font-weight:700;font-size:34px;line-height:1.05;letter-spacing:.02em;text-transform:uppercase;margin-top:26px}
.cv .cv-palavra{font-family:var(--cv-titulo);font-weight:600;font-size:22px;line-height:1;letter-spacing:.44em;padding-left:.44em;text-transform:uppercase;margin-top:20px}
.cv .cv-fio{display:block;width:44px;height:2px;border-radius:2px;background:var(--cv-ouro);margin-top:16px}
.cv .cv-arte-pe{margin-top:14px}
.cv .cv-quando{font-family:var(--cv-serifa);font-style:italic;font-weight:500;font-size:21px;line-height:1.3;color:var(--cv-ouro)}
.cv .cv-onde{font-size:14px;line-height:1.4;margin-top:6px;opacity:.86}
/* fora do convite, no celular, a arte vira uma faixa: sobra tela para o passo */
.cv[data-arte="enxuta"] .cv-arte{padding-bottom:48px}
.cv[data-arte="enxuta"] .cv-logo{width:auto;height:74px;margin-top:12px}
.cv[data-arte="enxuta"] .cv-nome{font-size:22px;margin-top:14px}
.cv[data-arte="enxuta"] .cv-palavra,.cv[data-arte="enxuta"] .cv-fio,.cv[data-arte="enxuta"] .cv-arte-pe,.cv[data-arte="enxuta"] .cv-raios{display:none}

/* ---------- o passo da vez ---------- */
.cv .cv-lado{position:relative;flex:1;display:flex;flex-direction:column;margin-top:-28px;border-radius:28px 28px 0 0;background:var(--cv-creme);padding:30px 22px calc(env(safe-area-inset-bottom) + 18px)}
.cv .cv-passo{width:100%;max-width:468px;margin:0 auto;flex:1;animation:cv-entra .32s ease-out both}
@keyframes cv-entra{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.cv .cv-etapas{display:flex;gap:8px;list-style:none;margin-bottom:24px}
.cv .cv-etapas li{flex:1;border-top:3px solid var(--cv-linha);padding-top:9px;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--cv-areia-escura)}
.cv .cv-etapas li[data-estado="feita"],.cv .cv-etapas li[data-estado="atual"]{border-top-color:var(--cv-ouro);color:var(--cv-tinta)}
.cv .cv-titulo{font-family:var(--cv-titulo);font-weight:600;font-size:29px;line-height:1.14;letter-spacing:-.015em;color:var(--cv-tinta);outline:none}
.cv .cv-texto{font-size:16px;line-height:1.55;color:var(--cv-texto);margin-top:10px}
.cv .cv-destaque{font-family:var(--cv-serifa);font-style:italic;font-weight:500;font-size:21px;line-height:1.35;color:var(--cv-areia-escura);margin-top:8px}
.cv .cv-rotulo{display:block;font-family:var(--cv-corpo);font-size:11px;font-weight:600;line-height:1.3;letter-spacing:.14em;text-transform:uppercase;color:var(--cv-areia-escura)}

/* os dias */
.cv .cv-quadro{margin-top:22px;background:var(--cv-papel);border:1px solid var(--cv-linha);border-radius:20px;padding:6px 18px}
.cv .cv-quadro-linha{display:flex;gap:14px;align-items:center;padding:13px 0;border-bottom:1px solid var(--cv-linha);font-size:15px;line-height:1.35}
.cv .cv-quadro-linha:last-child{border-bottom:0}
.cv .cv-quadro-linha svg{flex:none;width:20px;height:20px;color:var(--cv-areia-escura)}
.cv .cv-quadro-linha b{display:block;font-weight:600;color:var(--cv-tinta)}
.cv .cv-quadro-linha span{display:block;font-size:13.5px;color:var(--cv-texto)}
.cv .cv-dias{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:22px;list-style:none}
.cv .cv-dias[data-quantos="1"]{grid-template-columns:minmax(0,1fr)}
.cv .cv-dias[data-quantos="2"]{grid-template-columns:repeat(2,minmax(0,1fr))}
.cv .cv-dia{position:relative;background:var(--cv-papel);border:1.5px solid var(--cv-linha);border-radius:18px;padding:14px 8px 12px;text-align:center}
.cv .cv-dia-semana{display:block;font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--cv-areia-escura)}
.cv .cv-dia-numero{display:block;font-family:var(--cv-titulo);font-weight:600;font-size:30px;line-height:1.1;color:var(--cv-tinta);margin-top:4px}
.cv .cv-dia-resto{display:block;font-size:13px;color:var(--cv-texto);margin-top:2px}
.cv label.cv-dia{cursor:pointer;padding-top:38px;transition:border-color .15s,background-color .15s}
.cv label.cv-dia .cv-check{position:absolute;top:10px;left:10px}
.cv label.cv-dia[data-marcado="sim"]{border-color:var(--cv-tinta);background:var(--cv-creme)}

/* botões */
.cv .cv-acoes{display:flex;flex-direction:column;gap:10px;margin-top:26px}
.cv .cv-botao{width:100%;height:56px;border-radius:999px;font-family:var(--cv-titulo);font-size:16px;font-weight:600;letter-spacing:-.005em;box-shadow:0 16px 28px -18px var(--cv-fundo)}
.cv .cv-botao svg{width:19px;height:19px}
.cv .cv-botao-2{width:100%;height:54px;border-radius:999px;border:1.5px solid var(--cv-tinta);background:transparent;color:var(--cv-tinta);font-family:var(--cv-titulo);font-size:15.5px;font-weight:600}
.cv .cv-botao-2:hover{background:var(--cv-papel);border-color:var(--cv-tinta)}
.cv .cv-link{display:block;width:100%;min-height:44px;padding:10px;background:none;border:0;border-radius:12px;cursor:pointer;font:inherit;font-size:15px;font-weight:500;color:var(--cv-texto);text-decoration:underline;text-underline-offset:4px;text-align:center}
.cv .cv-link:hover{color:var(--cv-tinta)}
.cv .cv-link:focus-visible{outline:2px solid var(--cv-tinta);outline-offset:2px}
.cv .cv-nota{font-size:13.5px;line-height:1.45;color:var(--cv-texto);text-align:center}

/* formulário */
.cv .cv-form{margin-top:22px;display:flex;flex-direction:column;gap:16px}
.cv .cv-campo-grupo{display:flex;flex-direction:column;gap:7px}
.cv .cv-campo{height:54px;border-radius:14px;border:1.5px solid var(--cv-linha);background:var(--cv-papel);padding:0 16px;font-size:16px;color:var(--cv-tinta)}
.cv .cv-campo[aria-invalid="true"]{border-color:var(--cv-erro)}
.cv .cv-erro{font-size:13.5px;line-height:1.4;font-weight:500;color:var(--cv-erro)}
.cv .cv-aviso{border-radius:14px;border:1.5px solid var(--cv-erro);background:var(--cv-papel);padding:12px 14px;font-size:14.5px;line-height:1.45;font-weight:500;color:var(--cv-erro)}
.cv .cv-grupo{border:0;margin:0;padding:0;min-width:0}
.cv .cv-grupo legend{padding:0}
.cv .cv-grupo .cv-dias{margin-top:10px}
.cv .cv-check{flex:none;width:22px;height:22px;border-radius:7px;border:1.5px solid var(--cv-areia-escura);background:var(--cv-papel)}
.cv .cv-check[data-state="checked"]{background:var(--cv-ouro);border-color:var(--cv-tinta);color:var(--cv-tinta)}
.cv .cv-caixa{display:flex;gap:12px;align-items:flex-start;cursor:pointer;font-size:15px;line-height:1.45;color:var(--cv-tinta);padding:4px 0}
.cv .cv-caixa[data-erro="sim"] .cv-check{border-color:var(--cv-erro)}

/* facial */
.cv .cv-feito{display:flex;gap:10px;align-items:flex-start;border-radius:14px;background:var(--cv-papel);border:1px solid var(--cv-linha);padding:12px 14px;font-size:14.5px;line-height:1.45;color:var(--cv-tinta);margin-bottom:22px}
.cv .cv-feito svg{flex:none;width:20px;height:20px;margin-top:1px;color:var(--cv-verde)}
.cv .cv-facial{margin-top:20px}
.cv .cv-silhueta{width:88px;height:88px;margin:0 auto;border-radius:50%;border:3px solid var(--cv-ouro);background:var(--cv-papel);overflow:hidden}
.cv .cv-silhueta svg{display:block;width:100%;height:100%;fill:var(--cv-areia);opacity:.55}
.cv .cv-aceite{margin-top:20px;background:var(--cv-papel);border:1px solid var(--cv-linha);border-radius:20px;padding:18px}
.cv .cv-aceite-texto{margin-top:10px;font-size:14.5px;line-height:1.55;color:var(--cv-texto);white-space:pre-line}
.cv .cv-aceite-politica{display:inline-block;margin-top:10px;font-size:14px;font-weight:500;color:var(--cv-tinta);text-decoration:underline;text-underline-offset:4px;border-radius:6px}
.cv .cv-aceite-politica:focus-visible{outline:2px solid var(--cv-tinta);outline-offset:3px}
.cv .cv-aceite .cv-caixa{margin-top:14px;padding-top:14px;border-top:1px solid var(--cv-linha);font-weight:500}
.cv .cv-aceite .cv-erro{margin-top:8px}
.cv .cv-facial .cv-acoes{margin-top:20px}

/* a oferta da facial para quem confirmou sem ela */
.cv .cv-oferta{margin-top:20px;border-radius:22px;background:var(--cv-fundo);color:var(--cv-papel);padding:18px 18px 20px;display:flex;flex-direction:column;gap:16px}
.cv .cv-oferta-texto{display:flex;gap:14px;align-items:flex-start}
.cv .cv-oferta-texto svg{flex:none;width:30px;height:30px;margin-top:2px;color:var(--cv-ouro)}
.cv .cv-oferta h2{font-family:var(--cv-titulo);font-size:18px;font-weight:600;line-height:1.25;letter-spacing:-.01em}
.cv .cv-oferta p{font-size:14.5px;line-height:1.5;margin-top:4px;opacity:.88}
.cv .cv-oferta .cv-botao{box-shadow:none}

/* presença confirmada */
.cv .cv-selo-ok{display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:var(--cv-verde);color:var(--cv-papel);margin-bottom:16px}
.cv .cv-selo-ok svg{width:26px;height:26px}
.cv .cv-ingresso{margin-top:22px;background:var(--cv-papel);border:1px solid var(--cv-linha);border-radius:24px;overflow:hidden;box-shadow:0 26px 44px -34px var(--cv-fundo)}
.cv .cv-ingresso-topo{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--cv-fundo);color:var(--cv-papel);padding:14px 20px}
.cv .cv-ingresso-topo b{font-family:var(--cv-titulo);font-size:13px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:var(--cv-ouro)}
.cv .cv-ingresso-topo span{font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;opacity:.86}
.cv .cv-ingresso-corpo{display:flex;flex-direction:column;align-items:center;gap:18px;padding:22px 20px}
.cv .cv-qr{flex:none;text-align:center}
.cv .cv-qr-moldura{display:inline-block;padding:10px;border-radius:16px;border:1px solid var(--cv-linha);background:var(--cv-papel);line-height:0}
.cv .cv-qr .cv-rotulo{margin-bottom:10px}
.cv .cv-ingresso-dados{width:100%;display:flex;flex-direction:column;gap:14px;border-top:1.5px dashed var(--cv-linha);padding-top:18px}
.cv .cv-ingresso-dados p{font-size:15.5px;line-height:1.4;font-weight:600;color:var(--cv-tinta);margin-top:3px}
.cv .cv-ingresso-dados ul{list-style:none;margin-top:3px}
.cv .cv-ingresso-dados li{font-size:15.5px;line-height:1.5;font-weight:600;color:var(--cv-tinta)}
.cv .cv-email{display:block;font-weight:600;color:var(--cv-tinta);overflow-wrap:anywhere}

/* telas sem festival: abrindo, link inválido, encerrado, falha */
.cv .cv-so{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:48px 28px}
.cv .cv-so-caixa{width:100%;max-width:420px}
.cv .cv-so-marca{display:flex;align-items:center;justify-content:center;width:64px;height:64px;margin:0 auto 22px;border-radius:50%;background:var(--cv-fundo);color:var(--cv-ouro)}
.cv .cv-so-marca svg{width:38px;height:38px}
.cv .cv-so .cv-acoes{max-width:300px;margin-left:auto;margin-right:auto}
.cv .cv-girando{width:30px;height:30px;color:var(--cv-areia-escura);animation:cv-gira 1s linear infinite}
@keyframes cv-gira{to{transform:rotate(360deg)}}

.cv .cv-pe{flex:none;margin-top:34px;text-align:center;font-size:12px;line-height:1.4;letter-spacing:.02em;color:var(--cv-areia-escura)}
.cv .cv-pe b{font-family:var(--cv-titulo);font-weight:600;color:var(--cv-tinta)}

/* celular baixo: o convite inteiro numa tela */
@media (max-height:720px) and (max-width:1023px){
  .cv .cv-logo{width:min(52vw,200px)}
  .cv .cv-palavra{margin-top:18px;font-size:19px}
}

/* ---------- computador: duas colunas, layout próprio ---------- */
@media (min-width:1024px){
  .cv{display:grid;grid-template-columns:minmax(0,1.06fr) minmax(0,1fr);align-items:start}
  .cv .cv-arte,.cv[data-arte="enxuta"] .cv-arte{position:sticky;top:0;height:100vh;justify-content:space-between;padding:48px 56px 56px}
  .cv .cv-arte-veu{opacity:.42}
  .cv .cv-raios,.cv[data-arte="enxuta"] .cv-raios{display:block;right:-190px;bottom:-170px;width:680px;height:680px}
  .cv .cv-patrocinador{font-size:13px}
  .cv .cv-logo,.cv[data-arte="enxuta"] .cv-logo{width:min(27vw,400px);height:auto;margin-top:0}
  .cv .cv-nome,.cv[data-arte="enxuta"] .cv-nome{font-size:56px;margin-top:0}
  .cv .cv-palavra,.cv[data-arte="enxuta"] .cv-palavra{display:block;font-size:30px;margin-top:40px}
  .cv .cv-fio,.cv[data-arte="enxuta"] .cv-fio{display:block;margin-top:26px}
  .cv .cv-arte-pe,.cv[data-arte="enxuta"] .cv-arte-pe{display:block;margin-top:0}
  .cv .cv-quando{font-size:28px}
  .cv .cv-onde{font-size:16px;margin-top:10px}
  .cv .cv-lado{min-height:100vh;margin-top:0;border-radius:0;padding:56px clamp(40px,6vw,104px) 28px;justify-content:center}
  .cv .cv-passo{flex:none;max-width:480px}
  .cv .cv-titulo{font-size:38px}
  .cv .cv-texto{font-size:17px}
  .cv .cv-destaque{font-size:24px}
  .cv .cv-etapas{margin-bottom:34px}
  .cv .cv-form{gap:18px}
  .cv .cv-ingresso-corpo{flex-direction:row;align-items:center;gap:26px;padding:24px 26px}
  .cv .cv-ingresso-dados{border-top:0;padding-top:0;border-left:1.5px dashed var(--cv-linha);padding-left:26px}
  .cv .cv-so{grid-column:1 / -1;min-height:100vh}
  .cv .cv-pe{margin-top:44px}
}
@media (prefers-reduced-motion:reduce){
  .cv .cv-passo,.cv .cv-girando{animation:none}
  .cv label.cv-dia{transition:none}
}
`;

/** Os raios do sol, desenhados aqui: enfeite de reserva para quando a arte não vem. */
function Raios({ className }: { className?: string }) {
  const raios = useMemo(() => {
    const comprimentos = [1, 0.62, 0.86, 0.5, 0.94, 0.58, 0.78, 0.46, 1, 0.66, 0.84, 0.52, 0.92, 0.6, 0.8, 0.48, 0.96, 0.64, 0.74, 0.54, 0.9, 0.56, 0.82, 0.5];
    return comprimentos.map((c, i) => {
      const angulo = (i / comprimentos.length) * Math.PI * 2;
      const dentro = 62;
      const fora = dentro + 30 + c * 104;
      const ponto = (raio: number) => `${(200 + Math.cos(angulo) * raio).toFixed(1)} ${(200 + Math.sin(angulo) * raio).toFixed(1)}`;
      return `M${ponto(dentro)}L${ponto(fora)}`;
    });
  }, []);
  return (
    <svg className={className} viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <path d={raios.join('')} stroke="currentColor" strokeWidth="7" strokeLinecap="butt" fill="none" />
    </svg>
  );
}

/** O dia de um evento, do jeito do quadradinho: SEX · 22 · jan, 8h. */
function TextoDoDia({ evento }: { evento: Pick<EventoDoConvite, 'data' | 'hora'> }) {
  const p = partesDaData(evento.data);
  if (!p) return null;
  const hora = horaCurta(evento.hora);
  return (
    <>
      <span className="cv-dia-semana">{p.semanaCurta}</span>
      <span className="cv-dia-numero">{p.dia}</span>
      <span className="cv-dia-resto">{hora ? `${p.mesCurto}, ${hora}` : p.mesCurto}</span>
    </>
  );
}

const Convite = () => {
  const { token = '' } = useParams<{ token: string }>();
  const idNome = useId();
  const idEmail = useId();
  const idCelular = useId();
  const idLembrete = useId();
  const idErroDias = useId();
  const idOferta = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const primeiraVez = useRef(true);

  const [passo, setPasso] = useState<Passo>('abrindo');
  const [info, setInfo] = useState<InfoDoConvite | null>(null);
  const [codigoFora, setCodigoFora] = useState<CodigoDeErroDoConvite>('link_invalido');
  // `convite_encerrado` traz a campanha: a tela de encerrado mantém a cara do festival
  const [campanhaDeFora, setCampanhaDeFora] = useState<CampanhaDoConvite | null>(null);
  const [codigoFalha, setCodigoFalha] = useState<CodigoDeErroDoConvite>('erro');

  // o formulário
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [celular, setCelular] = useState('');
  const [dias, setDias] = useState<string[]>([]);
  const [lembrete, setLembrete] = useState(false);
  const [erroDoCampo, setErroDoCampo] = useState<Partial<Record<CampoDoConvite | 'dias', string>>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // o resultado
  // o texto que vai DENTRO do QR Code: o `qr` do servidor (o mesmo do e-mail); sem ele, o código de entrada
  const [textoDoQr, setTextoDoQr] = useState<string | null>(null);
  // quem acabou de escolher "seguir sem a facial" não precisa da oferta no alto da tela
  const [seguiuSemFacial, setSeguiuSemFacial] = useState(false);
  const [ingressos, setIngressos] = useState<IngressoDoConvite[]>([]);
  const [emailEnviado, setEmailEnviado] = useState<boolean | null>(null);
  const [facialCadastrada, setFacialCadastrada] = useState(false);
  // Quem avisou que não vai PODE voltar atrás pelo mesmo link (decisão do dono, 21/12/2026):
  // o "Voltar" do formulário devolve a pessoa para a tela de onde ela veio.
  const [avisouQueNaoVai, setAvisouQueNaoVai] = useState(false);

  /** Link inválido ou convite encerrado: tela própria. Devolve se era um desses. */
  const sairSeFora = useCallback((r: ErroDoConvite): boolean => {
    if (r.code !== 'link_invalido' && r.code !== 'convite_encerrado') return false;
    setCodigoFora(r.code);
    setCampanhaDeFora(r.code === 'convite_encerrado' ? (r.campanha ?? null) : null);
    setPasso('fora');
    return true;
  }, []);

  const abrir = useCallback(async () => {
    setPasso('abrindo');
    const r = await conviteInfo(token);
    if (r.ok === false) {
      if (sairSeFora(r)) {
        /* tela própria */
      } else {
        setCodigoFalha(r.code === 'limite' ? 'limite' : 'erro');
        setPasso('falha');
      }
      return;
    }
    setInfo(r);
    setNome(r.convidado.nome || '');
    setEmail(r.convidado.email || '');
    setCelular(celularFormatado(r.convidado.celular || ''));
    setFacialCadastrada(r.facial?.cadastrada === true);
    const semIngresso = semIngressoVivo(r);
    const qr = semIngresso ? null : (r.qr ?? r.codigo_entrada ?? null);
    setTextoDoQr(qr);
    setIngressos(semIngresso ? [] : (r.ingressos ?? []));
    // o e-mail do ingresso: só o que o servidor afirma (sem o campo, a tela não promete e-mail)
    setEmailEnviado(typeof r.email_ingresso_enviado === 'boolean' ? r.email_ingresso_enviado : null);
    const situacao = r.convidado.situacao;
    setAvisouQueNaoVai(situacao === 'nao_vai');
    if (semIngresso) setPasso('cancelada');
    else if (situacao === 'confirmado' && !qr) {
      // ingresso sem o texto do QR Code é resposta quebrada: melhor pedir de novo do que
      // dizer "mostre o QR Code" sem QR Code na tela
      setCodigoFalha('erro');
      setPasso('falha');
    } else if (situacao === 'confirmado') setPasso('confirmado');
    else if (situacao === 'nao_vai') setPasso('nao_vai');
    else setPasso('convite');
  }, [token, sairSeFora]);

  useEffect(() => {
    void abrir();
  }, [abrir]);

  // A cada passo: volta ao topo e leva o leitor de tela para o título novo.
  useEffect(() => {
    if (passo === 'abrindo') return;
    if (primeiraVez.current) {
      primeiraVez.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
    tituloRef.current?.focus({ preventScroll: true });
  }, [passo]);

  const confirmar = async (evento: FormEvent) => {
    evento.preventDefault();
    if (!info || enviando) return;
    const erros: typeof erroDoCampo = {};
    const nomeLimpo = nome.trim().replace(/\s+/g, ' ');
    const emailLimpo = email.trim();
    const celularLimpo = numerosDoCelular(celular);
    if (nomeLimpo.length < 3) erros.nome = 'Escreva o seu nome.';
    if (!EMAIL_VALIDO.test(emailLimpo)) erros.email = 'Confira o e-mail.';
    if (celularLimpo.length < 10) erros.celular = 'Escreva o celular com o DDD.';
    if (info.lista.marca_dias && dias.length === 0) erros.dias = MENSAGEM_DO_ERRO.sem_dia;
    setErroDoCampo(erros);
    setAviso(null);
    if (Object.keys(erros).length > 0) return;

    setEnviando(true);
    const r = await conviteConfirmar(token, {
      nome: nomeLimpo,
      email: emailLimpo,
      celular: celularLimpo,
      lembrete_whatsapp: lembrete,
      ...(info.lista.marca_dias ? { dias } : {}),
    });
    setEnviando(false);

    if (r.ok === false) {
      if (sairSeFora(r)) {
        /* tela própria */
      } else if (r.code === 'dados_invalidos' && r.campo) {
        const recado: Record<CampoDoConvite, string> = {
          nome: 'Confira o nome.',
          // aquele e-mail já confirmou naquele dia: recado próprio, e nenhum QR Code aparece
          email: r.motivo === 'email_ja_confirmado' ? MENSAGEM_EMAIL_JA_CONFIRMADO : 'Confira o e-mail.',
          celular: 'Confira o celular, com o DDD.',
        };
        setErroDoCampo({ [r.campo]: recado[r.campo] ?? MENSAGEM_DO_ERRO.dados_invalidos });
      } else if (r.code === 'sem_dia') {
        setErroDoCampo({ dias: MENSAGEM_DO_ERRO.sem_dia });
      } else {
        setAviso(MENSAGEM_DO_ERRO[r.code] ?? MENSAGEM_DO_ERRO.erro);
      }
      return;
    }
    setNome(nomeLimpo);
    setEmail(emailLimpo);
    // confirmou mas a resposta veio sem ingresso ou sem o texto do QR Code: quem decide a
    // tela é o servidor, lido de novo (nunca "Presença confirmada" sem ingresso)
    if ((r.ingressos ?? []).length === 0 || !(r.qr ?? r.codigo_entrada)) {
      void abrir();
      return;
    }
    setAvisouQueNaoVai(false);
    setTextoDoQr(r.qr ?? r.codigo_entrada ?? null);
    setIngressos(r.ingressos ?? []);
    setEmailEnviado(r.email_enviado);
    setPasso(facialCadastrada ? 'confirmado' : 'facial');
  };

  const versaoDoAceite = info?.aceite_facial?.versao ?? '';
  const enviarFoto = useCallback(
    async (foto: string): Promise<{ ok: true } | { ok: false; mensagem: string }> => {
      const r = await conviteFacial(token, versaoDoAceite, foto);
      if (r.ok === true) {
        setFacialCadastrada(r.facial?.cadastrada !== false);
        return { ok: true };
      }
      if (r.code === 'nao_confirmado') {
        // o servidor não tem a confirmação: volta ao formulário
        setAviso(MENSAGEM_DO_ERRO.nao_confirmado);
        setPasso('dados');
      } else if (r.code === 'facial_invalida') {
        // o texto do aceite mudou enquanto a pessoa lia: o servidor manda o novo, a
        // câmera fecha e a autorização é pedida de novo (ninguém aceita texto que não leu)
        const novoAceite = r.aceite_facial;
        if (r.motivo === 'versao_do_aceite' && novoAceite) {
          setInfo((atual) => (atual ? { ...atual, aceite_facial: novoAceite } : atual));
        }
        const doMotivo = MENSAGEM_DA_FACIAL[r.motivo as MotivoDaFacial];
        return { ok: false, mensagem: doMotivo ?? MENSAGEM_DO_ERRO.facial_invalida };
      } else sairSeFora(r);
      return { ok: false, mensagem: MENSAGEM_DO_ERRO[r.code] ?? MENSAGEM_DO_ERRO.erro };
    },
    [token, versaoDoAceite, sairSeFora],
  );

  const recusar = async () => {
    if (enviando) return;
    setEnviando(true);
    setAviso(null);
    const r = await conviteRecusar(token);
    setEnviando(false);
    if (r.ok === true) {
      setAvisouQueNaoVai(true);
      setPasso('nao_vai');
      return;
    }
    if (sairSeFora(r)) return;
    // quem já confirmou não recusa por aqui: a página relê o convite e mostra a presença confirmada
    if (r.code === 'ja_confirmado') void abrir();
    else setAviso(MENSAGEM_DO_ERRO[r.code] ?? MENSAGEM_DO_ERRO.erro);
  };

  const marcarDia = (id: string, marcado: boolean) => {
    setDias((atuais) => (marcado ? Array.from(new Set([...atuais, id])) : atuais.filter((d) => d !== id)));
    if (marcado) setErroDoCampo((e) => ({ ...e, dias: undefined }));
  };

  // ---- cores: as do festival quando vêm certas, a reserva quando não ----
  const campanha = info?.campanha ?? (passo === 'fora' ? campanhaDeFora : null);
  const corPrimaria = campanha?.cor_primaria;
  const corDeFundo = campanha?.cor_fundo;
  const ouro: string = corValida(corPrimaria) ? corPrimaria : TOKENS.ouro;
  // o fundo precisa ser escuro: é ele que segura a letra clara da arte e é a tinta do texto
  const fundo: string = corDeFundo && corEscura(corDeFundo) ? corDeFundo : TOKENS.fundo;
  const estilo = {
    '--cv-ouro': ouro,
    '--cv-fundo': fundo,
    '--cv-tinta': fundo,
    '--cv-creme': TOKENS.creme,
    '--cv-papel': TOKENS.papel,
    '--cv-areia': corValida(campanha?.cor_apoio) ? (campanha?.cor_apoio as string) : TOKENS.areia,
    '--cv-areia-escura': TOKENS.areiaEscura,
    '--cv-linha': TOKENS.linha,
    '--cv-texto': TOKENS.texto,
    '--cv-verde': TOKENS.verde,
    '--cv-erro': TOKENS.erro,
    '--cv-titulo': "'Sora', system-ui, sans-serif",
    '--cv-corpo': "'Inter', system-ui, sans-serif",
    '--cv-serifa': "'Lora', Georgia, serif",
    // as variáveis do site, trocadas só aqui dentro (botão, campo e caixa de marcar)
    '--primary': hexParaHsl(ouro, ''),
    '--primary-foreground': hexParaHsl(corEscura(ouro) ? TOKENS.papel : fundo, ''),
    '--foreground': hexParaHsl(fundo, ''),
    '--background': hexParaHsl(TOKENS.creme, ''),
    '--secondary': hexParaHsl(TOKENS.papel, ''),
    '--muted-foreground': hexParaHsl(TOKENS.areiaEscura, ''),
    '--border': hexParaHsl(TOKENS.linha, ''),
    '--input': hexParaHsl(TOKENS.linha, ''),
    '--ring': hexParaHsl(fundo, ''),
  } as CSSProperties;

  const nomeDoFestival = campanha?.nome || 'Convite';
  const titulo = campanha ? `Convite · ${nomeDoFestival}` : 'Convite';
  const cabeca = (
    <Helmet>
      <title>{titulo}</title>
      <meta name="robots" content="noindex, nofollow" />
      <link rel="stylesheet" href={FONTE_SERIFA} />
    </Helmet>
  );

  const pe = (
    <footer className="cv-pe">
      Credenciamento por <b>FestPag</b>
    </footer>
  );

  // ---- telas sem festival: abrindo, link inválido, encerrado, falha ----
  if (passo === 'abrindo' || passo === 'falha' || !campanha || (!info && passo !== 'fora')) {
    return (
      <div className="cv" style={estilo}>
        {cabeca}
        <style>{CV_CSS}</style>
        <main className="cv-so">
          {passo !== 'fora' && passo !== 'falha' ? (
            <div className="cv-so-caixa" role="status">
              <Loader2 className="cv-girando" style={{ margin: '0 auto' }} aria-hidden="true" />
              <p className="cv-texto">Abrindo o seu convite</p>
            </div>
          ) : passo === 'fora' ? (
            <div className="cv-so-caixa">
              <div className="cv-so-marca" aria-hidden="true">
                <Raios />
              </div>
              {codigoFora === 'convite_encerrado' ? (
                <>
                  <h1 className="cv-titulo">Confirmações encerradas</h1>
                  <p className="cv-texto">{MENSAGEM_DO_ERRO.convite_encerrado}</p>
                </>
              ) : (
                <>
                  <h1 className="cv-titulo">Este link não é válido.</h1>
                  <p className="cv-texto">Fale com quem enviou o seu convite.</p>
                </>
              )}
            </div>
          ) : (
            <div className="cv-so-caixa">
              <div className="cv-so-marca" aria-hidden="true">
                <Raios />
              </div>
              <h1 className="cv-titulo">Não deu para abrir o convite</h1>
              <p className="cv-texto" role="alert">
                {MENSAGEM_DO_ERRO[codigoFalha]}
              </p>
              <div className="cv-acoes">
                <Button type="button" size="lg" className="cv-botao" onClick={() => void abrir()}>
                  Tentar de novo
                </Button>
              </div>
            </div>
          )}
          {passo !== 'abrindo' && pe}
        </main>
      </div>
    );
  }

  // ---- telas com o festival ----
  const eventos = info?.eventos ?? [];
  // as datas: o texto pronto do servidor; sem ele, montado aqui a partir dos eventos
  const quando = (campanha.quando || '').trim() || resumoDasDatas(eventos.map((e) => e.data));
  const onde = campanha.local || eventos[0]?.local || '';
  const etapa = ETAPA_DO_PASSO[passo];
  const saudacao = primeiroNome(nome || info?.convidado.nome || '');
  // os dias da pessoa: os ingressos emitidos; sem eles (não deveria), os eventos do convite
  const diasDoIngresso = (ingressos.length > 0 ? ingressos.map((i) => i.data) : eventos.map((e) => e.data))
    .filter(Boolean)
    .sort();

  return (
    <div className="cv" style={estilo} data-arte={ARTE_ENXUTA.includes(passo) ? 'enxuta' : 'inteira'} data-passo={passo}>
      {cabeca}
      <style>{CV_CSS}</style>

      <aside className="cv-arte" aria-label={`Convite do ${nomeDoFestival}`}>
        {campanha.arte_url ? (
          <img className="cv-arte-img" src={campanha.arte_url} alt="" decoding="async" />
        ) : (
          <Raios className="cv-raios" />
        )}
        <div className="cv-arte-veu" />
        <div className="cv-arte-base" />

        {campanha.patrocinador ? <p className="cv-patrocinador">{campanha.patrocinador}</p> : <span />}

        <div className="cv-arte-meio">
          {campanha.logo_url ? (
            <img className="cv-logo" src={campanha.logo_url} alt={nomeDoFestival} decoding="async" />
          ) : (
            <p className="cv-nome">{nomeDoFestival}</p>
          )}
          <p className="cv-palavra">Convite</p>
          <span className="cv-fio" aria-hidden="true" />
        </div>

        <div className="cv-arte-pe">
          {quando && <p className="cv-quando">{quando}</p>}
          {onde && <p className="cv-onde">{onde}</p>}
        </div>
      </aside>

      <main className="cv-lado">
        <div className="cv-passo" key={passo}>
          {etapa !== undefined && (
            <ol className="cv-etapas" aria-label="Passos da confirmação">
              {ETAPAS.map((rotulo, i) => (
                <li
                  key={rotulo}
                  data-estado={i < etapa ? 'feita' : i === etapa ? 'atual' : 'depois'}
                  aria-current={i === etapa ? 'step' : undefined}
                >
                  {rotulo}
                </li>
              ))}
            </ol>
          )}

          {passo === 'convite' && info && (
            <>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                {saudacao ? `Olá, ${saudacao}.` : 'Olá.'}
              </h1>
              <p className="cv-texto">
                Este é o seu convite para o {nomeDoFestival}. Confirme a sua presença para garantir a sua entrada.
              </p>

              {/* O local e o período já estão na arte (no alto no celular, à esquerda no
                  computador). Aqui entra só o que a arte não diz: o dia da semana e a hora. */}
              {eventos.length > 1 ? (
                <ul className="cv-dias" data-quantos={Math.min(eventos.length, 3)} aria-label="Dias do festival">
                  {eventos.map((e) => (
                    <li className="cv-dia" key={e.id} aria-label={dataPorExtenso(e.data)}>
                      <TextoDoDia evento={e} />
                    </li>
                  ))}
                </ul>
              ) : eventos[0] ? (
                <div className="cv-quadro">
                  <div className="cv-quadro-linha">
                    <CalendarDays aria-hidden="true" />
                    <div>
                      <b>{dataPorExtenso(eventos[0].data)}</b>
                      {horaCurta(eventos[0].hora) && <span>Às {horaCurta(eventos[0].hora)}</span>}
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="cv-acoes">
                <Button type="button" size="lg" className="cv-botao" onClick={() => setPasso('dados')}>
                  Confirmar presença
                </Button>
                <button
                  type="button"
                  className="cv-link"
                  onClick={() => {
                    setAviso(null);
                    setPasso('recusar');
                  }}
                >
                  Não vou poder ir
                </button>
              </div>
            </>
          )}

          {passo === 'dados' && info && (
            <>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                Confirme a sua presença
              </h1>
              <p className="cv-texto">Confira os seus dados. O ingresso vai para este e-mail.</p>

              <form className="cv-form" onSubmit={confirmar} noValidate>
                <div className="cv-campo-grupo">
                  <label className="cv-rotulo" htmlFor={idNome}>
                    Nome
                  </label>
                  <Input
                    id={idNome}
                    className="cv-campo"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    autoComplete="name"
                    maxLength={120}
                    aria-invalid={erroDoCampo.nome ? true : undefined}
                    aria-describedby={erroDoCampo.nome ? `${idNome}-erro` : undefined}
                  />
                  {erroDoCampo.nome && (
                    <p className="cv-erro" id={`${idNome}-erro`} role="alert">
                      {erroDoCampo.nome}
                    </p>
                  )}
                </div>

                <div className="cv-campo-grupo">
                  <label className="cv-rotulo" htmlFor={idEmail}>
                    E-mail
                  </label>
                  <Input
                    id={idEmail}
                    className="cv-campo"
                    type="email"
                    inputMode="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={160}
                    aria-invalid={erroDoCampo.email ? true : undefined}
                    aria-describedby={erroDoCampo.email ? `${idEmail}-erro` : undefined}
                  />
                  {erroDoCampo.email && (
                    <p className="cv-erro" id={`${idEmail}-erro`} role="alert">
                      {erroDoCampo.email}
                    </p>
                  )}
                </div>

                <div className="cv-campo-grupo">
                  <label className="cv-rotulo" htmlFor={idCelular}>
                    Celular
                  </label>
                  <Input
                    id={idCelular}
                    className="cv-campo"
                    type="tel"
                    inputMode="numeric"
                    value={celular}
                    onChange={(e) => setCelular(celularFormatado(e.target.value))}
                    autoComplete="tel-national"
                    placeholder="(21) 90000-0000"
                    aria-invalid={erroDoCampo.celular ? true : undefined}
                    aria-describedby={erroDoCampo.celular ? `${idCelular}-erro` : undefined}
                  />
                  {erroDoCampo.celular && (
                    <p className="cv-erro" id={`${idCelular}-erro`} role="alert">
                      {erroDoCampo.celular}
                    </p>
                  )}
                </div>

                {info.lista.marca_dias && eventos.length > 0 && (
                  <fieldset className="cv-grupo" aria-describedby={erroDoCampo.dias ? idErroDias : undefined}>
                    <legend className="cv-rotulo">Em quais dias você vem?</legend>
                    <div className="cv-dias" data-quantos={Math.min(eventos.length, 3)}>
                      {eventos.map((e) => {
                        const marcado = dias.includes(e.id);
                        return (
                          <label className="cv-dia" key={e.id} data-marcado={marcado ? 'sim' : 'nao'}>
                            <Checkbox
                              className="cv-check"
                              checked={marcado}
                              onCheckedChange={(v) => marcarDia(e.id, v === true)}
                              aria-label={dataPorExtenso(e.data)}
                            />
                            <TextoDoDia evento={e} />
                          </label>
                        );
                      })}
                    </div>
                    {erroDoCampo.dias && (
                      <p className="cv-erro" id={idErroDias} role="alert" style={{ marginTop: 8 }}>
                        {erroDoCampo.dias}
                      </p>
                    )}
                  </fieldset>
                )}

                <label className="cv-caixa" htmlFor={idLembrete}>
                  <Checkbox
                    id={idLembrete}
                    className="cv-check"
                    checked={lembrete}
                    onCheckedChange={(v) => setLembrete(v === true)}
                  />
                  <span>Quero receber lembrete pelo WhatsApp</span>
                </label>

                {aviso && (
                  <p className="cv-aviso" role="alert">
                    {aviso}
                  </p>
                )}

                <div className="cv-acoes" style={{ marginTop: 6 }}>
                  <Button type="submit" size="lg" className="cv-botao" disabled={enviando}>
                    {enviando ? (
                      <>
                        <Loader2 className="animate-spin" aria-hidden="true" />
                        Confirmando
                      </>
                    ) : (
                      'Confirmar'
                    )}
                  </Button>
                  <button
                    type="button"
                    className="cv-link"
                    onClick={() => setPasso(avisouQueNaoVai ? 'nao_vai' : 'convite')}
                    disabled={enviando}
                  >
                    Voltar
                  </button>
                </div>
              </form>
            </>
          )}

          {passo === 'facial' && info && (
            <>
              <p className="cv-feito" role="status">
                <Check aria-hidden="true" strokeWidth={3} />
                <span>
                  Presença confirmada.{' '}
                  {emailEnviado === true
                    ? 'O ingresso foi para o seu e-mail.'
                    : 'O seu ingresso fica guardado neste link.'}
                </span>
              </p>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                Cadastre a sua facial
              </h1>
              <p className="cv-texto">Com a facial, no dia é só olhar para o totem.</p>
              <AceiteFacialConvidado
                aceite={info.aceite_facial}
                // a câmera abre fora desta página (direto no <body>): as cores vão por aqui.
                // Cor principal escura sumiria no fundo escuro: aí o botão sai claro.
                cores={{ primaria: corEscura(ouro) ? TOKENS.papel : ouro, fundo }}
                enviarFoto={enviarFoto}
                onCadastrada={() => {
                  setFacialCadastrada(true);
                  setPasso('confirmado');
                }}
                onSeguirSemFacial={() => {
                  setSeguiuSemFacial(true);
                  setPasso('confirmado');
                }}
              />
            </>
          )}

          {passo === 'confirmado' && info && (
            <>
              <div className="cv-selo-ok" aria-hidden="true">
                <Check strokeWidth={3} />
              </div>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                Presença confirmada.
              </h1>
              <p className="cv-destaque">
                {facialCadastrada ? 'No dia, é só olhar para o totem.' : 'No dia, mostre o QR Code no totem.'}
              </p>

              {/* Quem volta ao link confirmado e SEM a facial (o botão "Cadastrar minha facial"
                  do e-mail do ingresso traz para cá) vê a oferta logo no alto. Ela leva ao
                  passo da facial, que mostra o aceite antes de abrir a câmera. */}
              {!facialCadastrada && !seguiuSemFacial && (
                <section className="cv-oferta" aria-labelledby={idOferta}>
                  <div className="cv-oferta-texto">
                    <ScanFace aria-hidden="true" />
                    <div>
                      <h2 id={idOferta}>Quer entrar pela facial?</h2>
                      <p>Cadastre a sua facial e, no dia, é só olhar para o totem.</p>
                    </div>
                  </div>
                  <Button type="button" size="lg" className="cv-botao" onClick={() => setPasso('facial')}>
                    Cadastrar a facial
                  </Button>
                </section>
              )}

              <section className="cv-ingresso" aria-label="O seu ingresso">
                <div className="cv-ingresso-topo">
                  <b>{nomeDoFestival}</b>
                  <span>Convite</span>
                </div>
                <div className="cv-ingresso-corpo">
                  {textoDoQr && (
                    <div className="cv-qr">
                      <span className="cv-rotulo">{facialCadastrada ? 'Segunda opção: QR Code' : 'O seu QR Code'}</span>
                      <div className="cv-qr-moldura">
                        <QRCodeSVG
                          value={textoDoQr}
                          size={148}
                          level="M"
                          role="img"
                          aria-label="QR Code do seu ingresso"
                        />
                      </div>
                    </div>
                  )}
                  <div className="cv-ingresso-dados">
                    <div>
                      <span className="cv-rotulo">Nome</span>
                      <p>{nome || info.convidado.nome}</p>
                    </div>
                    {diasDoIngresso.length > 0 && (
                      <div>
                        <span className="cv-rotulo">{diasDoIngresso.length > 1 ? 'Seus dias' : 'Seu dia'}</span>
                        <ul>
                          {diasDoIngresso.map((d) => (
                            <li key={d}>{dataPorExtenso(d)}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {onde && (
                      <div>
                        <span className="cv-rotulo">Local</span>
                        <p>{onde}</p>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              <p className="cv-texto" style={{ marginTop: 18 }}>
                {/* só o que o servidor afirma: enviado, falhou, ou (sem a informação) nada sobre e-mail */}
                {emailEnviado === true ? (
                  <>
                    O ingresso foi para o e-mail <span className="cv-email">{email || info.convidado.email}</span>
                  </>
                ) : emailEnviado === false ? (
                  'Não deu para enviar o e-mail agora. Guarde este link: ele abre o seu ingresso.'
                ) : (
                  'O seu ingresso fica guardado neste link.'
                )}
              </p>

              {!facialCadastrada && seguiuSemFacial && (
                <div className="cv-acoes" style={{ marginTop: 18 }}>
                  <Button type="button" size="lg" variant="outline" className="cv-botao-2" onClick={() => setPasso('facial')}>
                    <ScanFace aria-hidden="true" />
                    Cadastrar a facial
                  </Button>
                </div>
              )}
            </>
          )}

          {passo === 'recusar' && (
            <>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                Você não vai poder ir?
              </h1>
              <p className="cv-texto">Ao confirmar, a organização do festival fica sabendo que você não vem.</p>
              {aviso && (
                <p className="cv-aviso" role="alert" style={{ marginTop: 18 }}>
                  {aviso}
                </p>
              )}
              <div className="cv-acoes">
                <Button type="button" size="lg" variant="outline" className="cv-botao-2" onClick={recusar} disabled={enviando}>
                  {enviando ? (
                    <>
                      <Loader2 className="animate-spin" aria-hidden="true" />
                      Avisando
                    </>
                  ) : (
                    'Não vou poder ir'
                  )}
                </Button>
                <button type="button" className="cv-link" onClick={() => setPasso('convite')} disabled={enviando}>
                  Voltar ao convite
                </button>
              </div>
            </>
          )}

          {passo === 'cancelada' && (
            <>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                Presença cancelada
              </h1>
              <p className="cv-texto">A sua presença neste convite foi cancelada. Fale com quem enviou o seu convite.</p>
            </>
          )}

          {/* com o convite já aberto, o servidor pode responder "encerrado" ou "link inválido"
              a uma ação (confirmar, recusar, a foto): cada um com a sua frase */}
          {passo === 'fora' && codigoFora === 'convite_encerrado' && (
            <>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                Confirmações encerradas
              </h1>
              <p className="cv-texto">{MENSAGEM_DO_ERRO.convite_encerrado}</p>
            </>
          )}
          {passo === 'fora' && codigoFora !== 'convite_encerrado' && (
            <>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                Este link não é válido.
              </h1>
              <p className="cv-texto">Fale com quem enviou o seu convite.</p>
            </>
          )}

          {passo === 'nao_vai' && (
            <>
              <h1 className="cv-titulo" ref={tituloRef} tabIndex={-1}>
                {saudacao ? `Que pena, ${saudacao}.` : 'Que pena.'}
              </h1>
              <p className="cv-destaque">Obrigado por avisar.</p>
              <p className="cv-texto" style={{ marginTop: 14 }}>
                A organização do {nomeDoFestival} já sabe que você não vem. Se mudar de ideia, é só confirmar por este
                mesmo link.
              </p>
              {/* quem avisou que não vai pode voltar atrás: o servidor aceita a confirmação */}
              <div className="cv-acoes">
                <Button
                  type="button"
                  size="lg"
                  variant="outline"
                  className="cv-botao-2"
                  onClick={() => {
                    setAviso(null);
                    setErroDoCampo({});
                    setPasso('dados');
                  }}
                >
                  Mudei de ideia, quero confirmar
                </Button>
              </div>
            </>
          )}
        </div>
        {pe}
      </main>
    </div>
  );
};

export default Convite;
