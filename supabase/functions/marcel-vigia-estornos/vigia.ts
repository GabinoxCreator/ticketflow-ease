// vigia.ts: o que a `marcel-vigia-estornos` faz em cada rodada (OS-471).
//
// Separado do index.ts para dar para testar a rodada inteira sem banco e sem
// Safe2Pay: banco, consulta e aviso entram por fora (`Dependencias`).
//
// O QUE MUDOU NA OS-471 (02/12/2026):
//   1. Quem é conferido: só venda online paga pela Safe2Pay, com valor e com o
//      número da transação (a régua mora na função do banco
//      `vigia_estornos_elegiveis`). Antes, 55 dos 60 conferidos eram retiradas
//      grátis de R$ 0.
//   2. Rodízio: o banco devolve primeiro quem nunca foi tentado (o mais novo
//      antes) e depois quem foi tentado há mais tempo, e cada tentativa fica
//      gravada: com resposta (`registrar`) ou sem (`registrarFalha`). Pedido que
//      não responde vai para trás como os outros, então não trava a fila, e
//      segue contando como NÃO conferido. Toda venda da janela passa pela vigia
//      em ceil(vendas / lote) rodadas.
//   3. Só vale resposta de verdade: a API do Marcel devolve JSON também nos
//      erros (401 `api_key_invalida`, 403 `sistema_inativo`, 500, 503). Resposta
//      com `error` ou sem `status` é FALHA (quem lança é o `consultar` do
//      index.ts), entra nas falhas seguidas e não conta como conferida.
//   4. Os códigos: as duas tabelas discordam no 5. A documentação do Marcel
//      (API-PAGAMENTOS-INTEGRACAO.md) diz 1 pendente, 3 pago, 5 CANCELADO,
//      6 estornado, 7 erro, e não fala de 13, 15 nem 19. A tabela oficial da
//      Safe2Pay ("Status transacional") diz 5 EM DISPUTA (contestação aberta),
//      13 chargeback (contestação aceita), 15 contestação que a loja ganhou,
//      19 em devolução. A API do Marcel repassa o número da Safe2Pay (o Pix
//      devolvido do Quintal voltou '6'). Por isso o 5 tem texto neutro
//      ("cancelada ou em disputa"). Marcam: 5, 13, 6 e 19. 15 não é dinheiro
//      saindo. Antes da OS-471 o 13 passava calado.
//   5. Estorno que a própria casa fez pelo reembolso do sistema (reembolso
//      aprovado ou pago) não é contestação: não marca e não avisa. O reembolso
//      do pedido inteiro já vira `refunded` na aprovação, antes de o João
//      estornar, e a vigia nem olha; isto cobre o que sobra (o reembolso de parte
//      dos ingressos, em que o pedido segue pago).
//   6. 1ª passada (decisão do Gabriel de 01/12, "Um resumo só"): o pedido velho
//      (criado antes de a vigia nova começar) que voltar atrás na 1ª passada é
//      marcado para análise SEM aviso um a um; quando a passada termina vai UM
//      resumo. Depois, aviso normal por pedido. A marca leva
//      `review_reason.primeira_passada`, e o resumo lê dela: pedido marcado nunca
//      fica fora do resumo, mesmo se a edge morrer logo depois de marcar.
//   7. Mesmo achado de novo: se a vigia já marcou o pedido, alguém tirou a marca
//      e deixou o pedido pago, e a Safe2Pay continua dizendo o MESMO código da
//      última conferência, a vigia não marca nem avisa de novo (já foi analisado). Para a vigia parar de
//      olhar, o pedido tem de mudar de estado (reembolsado ou cancelado). Código
//      novo (ex.: 5 virou 13) marca e avisa.
//   8. A rodada cabe no tempo: para sozinha perto de `tempoMaxMs` (quem ficou
//      para trás é o primeiro da próxima) e desiste depois de algumas falhas
//      seguidas da Safe2Pay (fora do ar não se insiste 60 vezes).
//
// O QUE CONTINUA (decisão do Gabriel de 18/08): a vigia só MARCA o pedido para
// análise (`review_status = 'paid_no_delivery'`) e avisa. NÃO cancela, NÃO
// devolve vaga, NÃO mexe em ingresso nem em `status`. Pedido já marcado não é
// reavaliado.

export type PedidoDaVez = {
  id: string;
  status: string;
  provider_transaction_id: string | null;
  payment_method: string | null;
  total_amount: number | string;
  customer_name: string | null;
  event_id: string | null;
  evento: string | null;
  created_at: string;
  conferido_em: string | null;
  ultima_tentativa: string | null;
  ultimo_status: string | null;
  achado_anterior: string | null;
  /** A vigia já pôs a bandeira neste pedido alguma vez (`marcado_em`). */
  marcado_antes: boolean;
  da_primeira_passada: boolean;
  na_janela: number;
  nunca_conferidos: number;
  primeira_passada_falta: number;
};

export type CodigoAchado = 'cancelado_ou_disputa' | 'chargeback' | 'estorno' | 'em_devolucao';

export type Achado = {
  codigo: CodigoAchado;
  /** Vai no `review_reason.motivo`, que o painel e o bom dia mostram. */
  motivo: string;
  /** Cancelamento, disputa e chargeback não se explicam por um reembolso da
   *  casa; só o estorno e a devolução podem ser da própria casa. */
  podeSerDaCasa: boolean;
};

/** Os códigos que dizem "o dinheiro saiu, ou está saindo, de nós". */
export function classificar(status: string): Achado | null {
  switch (status) {
    case '5':
      // Marcel: "Cancelado". Safe2Pay: "Em disputa". Texto que serve aos dois.
      return { codigo: 'cancelado_ou_disputa', motivo: 'venda cancelada ou em disputa na SafeToPay', podeSerDaCasa: false };
    case '13':
      return { codigo: 'chargeback', motivo: 'chargeback detectado na SafeToPay', podeSerDaCasa: false };
    case '6':
      return { codigo: 'estorno', motivo: 'estorno detectado na SafeToPay', podeSerDaCasa: true };
    case '19':
      return { codigo: 'em_devolucao', motivo: 'devolução em andamento detectada na SafeToPay', podeSerDaCasa: true };
    default:
      return null;
  }
}

/**
 * O status de uma resposta do Marcel, ou LANÇA quando ela não é conferência.
 * A API devolve JSON também nos erros (401 `api_key_invalida`, 403
 * `sistema_inativo`, 500 com o texto do banco, 503 `auth_indisponivel`): com
 * `error` preenchido ou sem `status`, não houve resposta de verdade.
 */
export function statusDaResposta(resp: { status?: unknown; error?: unknown } | null | undefined): string {
  const erro = String(resp?.error ?? '').trim();
  const status = String(resp?.status ?? '').trim();
  // Erro junto com status: vale como falha, mas o status fica no motivo
  // gravado (`ultimo_erro`), para dar para ver o que a API disse.
  if (erro) throw new Error(`erro_da_api: ${erro.slice(0, 80)}${status ? ` (status ${status.slice(0, 10)})` : ''}`);
  if (!status) throw new Error('sem_status');
  return status;
}

export type Aviso = { tipo: string; titulo: string; mensagem: string; referencia?: string };

export type ResumoDaPrimeiraPassada = {
  fechou: boolean;
  falta?: number;
  conferidos?: number;
  quantos?: number;
  valor?: number | string;
  achados?: Array<{
    order_id: string; achado: string | null; status: string | null;
    valor: number | string; metodo: string | null; evento: string | null; cliente: string | null;
  }>;
};

export interface Dependencias {
  /** O lote desta rodada (função `vigia_estornos_da_vez`). */
  daVez(): Promise<PedidoDaVez[]>;
  /** Pergunta à Safe2Pay e devolve o status. LANÇA quando não houve resposta de
   *  verdade: rede, tempo, corpo ilegível, resposta com `error` ou sem `status`. */
  consultar(p: PedidoDaVez): Promise<string>;
  /** Número do reembolso aprovado ou pago pela casa para este pedido, ou null. */
  reembolsoDaCasa(orderId: string): Promise<number | string | null>;
  /** Marca para análise. true = marcou agora; false = já estava marcado ou mudou. */
  marcar(p: PedidoDaVez, achado: Achado, status: string, primeiraPassada: boolean): Promise<boolean>;
  /** Grava a conferência com resposta (função `vigia_estornos_registrar`). */
  registrar(orderId: string, status: string, achado: CodigoAchado | null, doResumo: boolean, daCasa: boolean, marcou: boolean): Promise<void>;
  /** Grava a tentativa sem resposta (função `vigia_estornos_registrar_falha`). */
  registrarFalha(orderId: string, motivo: string): Promise<void>;
  avisar(aviso: Aviso): Promise<boolean>;
  /** Função `vigia_estornos_fechar_primeira_passada`. */
  fecharPrimeiraPassada(): Promise<ResumoDaPrimeiraPassada>;
  /** O resumo não saiu: devolve a trava para a próxima rodada tentar de novo. */
  reabrirResumo(): Promise<void>;
  agora(): number;
  log(passo: string, dados?: unknown): void;
}

export type Opcoes = {
  /** A rodada para de perguntar quando passa disto (ms desde o começo). */
  tempoMaxMs: number;
  /** Falhas seguidas da Safe2Pay que encerram a rodada. */
  falhasSeguidasMax: number;
};

export type ResultadoDaRodada = {
  verificados: number;
  achados: number;
  marcados: number;
  avisos: number;
  estornos_da_casa: number;
  repetidos: number;
  indefinidos: number;
  falhas_ao_registrar: number;
  parou_por_tempo: boolean;
  parou_por_falhas: boolean;
  lote: number;
  na_janela: number;
  nunca_conferidos: number;
  primeira_passada_falta: number;
  status_vistos: Record<string, number>;
  resumo_primeira_passada: 'nao' | 'enviado' | 'falhou';
};

export function reais(v: number | string): string {
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function curto(texto: string | null | undefined, max: number, padrao: string): string {
  const t = String(texto ?? '').trim() || padrao;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function mensagemDoErro(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** O aviso de um pedido. Título até 120 letras e texto até 400 (a gestão corta no 120 e no 400). */
export function avisoDoPedido(p: PedidoDaVez, achado: Achado): Aviso {
  const valor = reais(p.total_amount);
  const cliente = curto(p.customer_name, 40, 'cliente');
  const evento = curto(p.evento, 40, 'evento');
  const ehPix = p.payment_method === 'pix';
  const meio = ehPix ? 'Pix' : 'cartão';
  const nadaDesfeito = 'O ingresso segue válido e a vaga segue vendida: nada foi desfeito sozinho.';

  let titulo: string;
  let mensagem: string;
  if (achado.codigo === 'cancelado_ou_disputa') {
    titulo = `Venda de ${valor} cancelada ou em disputa: precisa de análise`;
    mensagem = `A Safe2Pay mostra a compra de ${cliente} (${valor} no ${meio}, ${evento}) como cancelada ou em disputa `
      + `(contestação aberta no banco). Confira no painel da Safe2Pay. ${nadaDesfeito} Pedido ${p.id}.`;
  } else if (achado.codigo === 'chargeback') {
    titulo = `Chargeback de ${valor}: precisa de análise`;
    mensagem = `O banco aceitou a contestação de ${cliente} (${valor} no ${meio}, ${evento}) `
      + `e o dinheiro voltou ao comprador. ${nadaDesfeito} Pedido ${p.id}.`;
  } else if (ehPix) {
    titulo = `Pix de ${valor} devolvido e o pedido segue pago: precisa de análise`;
    mensagem = `O Pix de ${cliente} (${valor}, ${evento}) voltou ao comprador na Safe2Pay. `
      + `Pix só volta se a casa devolve ou pelo MED do banco (golpe). Se foi a casa, feche o pedido como reembolsado. `
      + `${nadaDesfeito} Pedido ${p.id}.`;
  } else {
    titulo = `Venda de ${valor} estornada no cartão: precisa de análise`;
    mensagem = `A compra de ${cliente} (${valor} no cartão, ${evento}) foi estornada na Safe2Pay e o pedido segue pago. `
      + `Se foi a casa, feche o pedido como reembolsado. ${nadaDesfeito} Pedido ${p.id}.`;
  }
  return { tipo: 'contestacao', titulo: titulo.slice(0, 120), mensagem: mensagem.slice(0, 400), referencia: p.id };
}

const ROTULO: Record<string, string> = {
  cancelado_ou_disputa: 'cancelada ou em disputa',
  chargeback: 'chargeback',
  estorno: 'estorno',
  em_devolucao: 'devolução',
};

/** O resumo único da 1ª passada (decisão do Gabriel de 01/12). */
export function avisoDoResumo(r: ResumoDaPrimeiraPassada): Aviso {
  const quantos = Number(r.quantos ?? 0);
  const conferidos = Number(r.conferidos ?? 0);
  const falta = Number(r.falta ?? 0);

  // O título é o que chega no push do celular: "nada voltou atrás" só quando
  // TODAS as vendas antigas responderam. Com venda sem resposta (a passada
  // fechou pelo prazo de 3 dias), o título diz isso primeiro.
  const semResposta = `${falta} venda${falta === 1 ? '' : 's'} antiga${falta === 1 ? '' : 's'} sem resposta da Safe2Pay`;
  const voltaram = `${quantos} venda${quantos === 1 ? '' : 's'} antiga${quantos === 1 ? '' : 's'} ${quantos === 1 ? 'voltou' : 'voltaram'} atrás (${reais(r.valor ?? 0)})`;
  let titulo: string;
  if (quantos === 0 && falta === 0) titulo = 'Vigia de estornos: vendas antigas conferidas, nada voltou atrás';
  else if (quantos === 0) titulo = `Vigia de estornos: ${semResposta}; das que responderam, nada voltou atrás`;
  else if (falta === 0) titulo = `Vigia de estornos: ${voltaram}`;
  else titulo = `Vigia de estornos: ${voltaram} e ${semResposta}`;

  // Quantas tiveram resposta de verdade e quantas ficaram sem: "nenhuma voltou
  // atrás" só vale para quem respondeu.
  const cabeca = conferidos === 0
    ? 'A 1ª passada NÃO teve resposta da Safe2Pay para nenhuma venda antiga.'
    : `A 1ª passada conferiu ${conferidos} vendas antigas com resposta da Safe2Pay.`;
  const fim = (falta > 0 ? ` ${falta} ficaram SEM resposta e seguem na vigia, com aviso normal.` : '')
    + ' Daqui em diante, aviso um a um.';
  if (quantos === 0) {
    const nada = conferidos === 0 ? '' : (falta > 0 ? ' Das que responderam, nenhuma voltou atrás.' : ' Nenhuma voltou atrás.');
    return { tipo: 'contestacao', titulo: titulo.slice(0, 120), mensagem: `${cabeca}${nada}${fim}`.slice(0, 400) };
  }

  // A lista entra até onde cabe (a gestão guarda 400 letras); o resto vira
  // "e mais N" e a lista inteira está no bom dia e no painel.
  const abre = ` ${quantos} ficaram marcadas para análise, sem aviso um a um`;
  const fecha = '. A lista inteira sai no bom dia e no painel (com problema).';
  const itens = (r.achados ?? []).slice(0, 3)
    .map((a) => `${curto(a.evento, 28, 'evento')} ${reais(a.valor)} ${ROTULO[a.achado ?? ''] ?? 'estorno'}`);
  let lista = '';
  let usados = 0;
  for (const item of itens) {
    const tentativa = `${lista}${usados === 0 ? ': ' : '; '}${item}`;
    const resto = quantos - (usados + 1);
    const tamanho = cabeca.length + abre.length + tentativa.length
      + (resto > 0 ? ` e mais ${resto}`.length : 0) + fecha.length + fim.length;
    if (tamanho > 400) break;
    lista = tentativa;
    usados++;
  }
  const maisAlgum = quantos - usados;
  const mensagem = `${cabeca}${abre}${lista}${maisAlgum > 0 && usados > 0 ? ` e mais ${maisAlgum}` : ''}${fecha}${fim}`;
  return { tipo: 'contestacao', titulo: titulo.slice(0, 120), mensagem: mensagem.slice(0, 400) };
}

export async function rodada(d: Dependencias, o: Opcoes): Promise<ResultadoDaRodada> {
  const comeco = d.agora();
  const lote = await d.daVez();

  const r: ResultadoDaRodada = {
    verificados: 0, achados: 0, marcados: 0, avisos: 0, estornos_da_casa: 0, repetidos: 0,
    indefinidos: 0, falhas_ao_registrar: 0, parou_por_tempo: false, parou_por_falhas: false,
    lote: lote.length,
    na_janela: lote[0]?.na_janela ?? 0,
    nunca_conferidos: lote[0]?.nunca_conferidos ?? 0,
    primeira_passada_falta: lote[0]?.primeira_passada_falta ?? 0,
    status_vistos: {},
    resumo_primeira_passada: 'nao',
  };

  const registrar = async (id: string, st: string, ach: CodigoAchado | null, doResumo: boolean, daCasa: boolean, marcou = false) => {
    try {
      await d.registrar(id, st, ach, doResumo, daCasa, marcou);
    } catch (e) {
      // Não registrar só faz o pedido voltar na próxima rodada. Não derruba nada.
      r.falhas_ao_registrar++;
      d.log('Falha ao registrar a conferência', { orderId: id, msg: mensagemDoErro(e) });
    }
  };

  let falhasSeguidas = 0;
  for (const p of lote) {
    if (d.agora() - comeco > o.tempoMaxMs) {
      // Quem ficou é o primeiro da próxima rodada (não foi tentado agora).
      r.parou_por_tempo = true;
      d.log('Tempo da rodada acabou', { conferidos: r.verificados, lote: lote.length });
      break;
    }

    let status: string;
    try {
      status = String(await d.consultar(p) ?? '').trim();
      if (!status) throw new Error('sem_status');
      falhasSeguidas = 0;
    } catch (e) {
      // Sem resposta de verdade: grava a tentativa (vai para trás na fila, sem
      // contar como conferido) e conta para desistir da rodada.
      r.indefinidos++;
      falhasSeguidas++;
      const motivo = mensagemDoErro(e);
      d.log('Falha ao consultar', { orderId: p.id, msg: motivo });
      try {
        await d.registrarFalha(p.id, motivo);
      } catch (e2) {
        r.falhas_ao_registrar++;
        d.log('Falha ao registrar a tentativa', { orderId: p.id, msg: mensagemDoErro(e2) });
      }
      if (falhasSeguidas >= o.falhasSeguidasMax) {
        r.parou_por_falhas = true;
        d.log('Safe2Pay falhando: rodada encerrada', { falhasSeguidas });
        break;
      }
      continue;
    }

    r.verificados++;
    r.status_vistos[status] = (r.status_vistos[status] ?? 0) + 1;

    const achado = classificar(status);
    if (!achado) {
      await registrar(p.id, status, null, false, false);
      continue;
    }

    r.achados++;

    // Estorno da própria casa pelo reembolso do sistema: não é contestação.
    if (achado.podeSerDaCasa) {
      let numero: number | string | null = null;
      try {
        numero = await d.reembolsoDaCasa(p.id);
      } catch (e) {
        // Na dúvida, marca e avisa: avisar demais é melhor que calar um estorno.
        d.log('Falha ao ler o reembolso; segue como estorno a analisar', { orderId: p.id, msg: mensagemDoErro(e) });
      }
      if (numero !== null && numero !== undefined) {
        r.estornos_da_casa++;
        d.log('Estorno da própria casa (reembolso do sistema): sem marca e sem aviso', { orderId: p.id, status, reembolso: numero });
        await registrar(p.id, status, achado.codigo, false, true);
        continue;
      }
    }

    // A vigia JÁ MARCOU este pedido, alguém tirou a marca (analisou) e a
    // Safe2Pay continua com o mesmo código da última conferência: não marca nem
    // avisa de novo. Sem marca anterior (estorno da casa, ou bandeira posta por
    // outra rotina) não é repetido: segue o caminho normal.
    if (p.marcado_antes && p.achado_anterior === achado.codigo && p.ultimo_status === status) {
      r.repetidos++;
      d.log('Mesmo achado da conferência anterior; a marca foi tirada por alguém: sem marca nova', { orderId: p.id, status });
      await registrar(p.id, status, achado.codigo, false, false);
      continue;
    }

    let marcou: boolean;
    try {
      marcou = await d.marcar(p, achado, status, p.da_primeira_passada);
    } catch (e) {
      // Não marcou: não registra, para voltar logo na próxima rodada.
      r.indefinidos++;
      d.log('Falha ao marcar', { orderId: p.id, msg: mensagemDoErro(e) });
      continue;
    }

    if (marcou) {
      r.marcados++;
      d.log('Venda paga que voltou atrás', { orderId: p.id, status, valor: p.total_amount, primeiraPassada: p.da_primeira_passada });
      if (!p.da_primeira_passada) {
        if (await d.avisar(avisoDoPedido(p, achado))) r.avisos++;
      }
    }
    await registrar(p.id, status, achado.codigo, marcou && p.da_primeira_passada, false, marcou);
  }

  // Fim da 1ª passada: UM resumo, uma vez só (a trava é do banco).
  try {
    const resumo = await d.fecharPrimeiraPassada();
    if (resumo?.fechou) {
      const ok = await d.avisar(avisoDoResumo(resumo));
      r.resumo_primeira_passada = ok ? 'enviado' : 'falhou';
      if (!ok) {
        d.log('Resumo da 1ª passada não saiu: tenta de novo na próxima rodada');
        try { await d.reabrirResumo(); } catch (e) {
          d.log('Falha ao reabrir o resumo', { msg: mensagemDoErro(e) });
        }
      } else {
        d.log('Resumo da 1ª passada enviado', { quantos: resumo.quantos, conferidos: resumo.conferidos, falta: resumo.falta });
      }
    }
  } catch (e) {
    d.log('Falha ao fechar a 1ª passada (tenta na próxima)', { msg: mensagemDoErro(e) });
  }

  return r;
}
