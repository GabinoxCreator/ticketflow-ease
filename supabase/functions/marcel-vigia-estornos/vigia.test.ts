// deno test --no-lock supabase/functions/marcel-vigia-estornos/vigia.test.ts
//
// OS-471: a rodada da vigia de estornos e contestações, com banco, Safe2Pay e
// aviso de mentira. Não substitui a prova no banco (ensaio na Doca); confere a
// regra: quem marca, quem avisa, quem vai no resumo, o que conta como
// conferido, quantas perguntas por rodada e quando a rodada para.
import { assert, assertEquals, assertThrows } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  avisoDoPedido, avisoDoResumo, classificar, rodada, statusDaResposta,
  type Aviso, type CodigoAchado, type Dependencias, type PedidoDaVez, type ResumoDaPrimeiraPassada,
} from "./vigia.ts";

function pedido(id: string, extra: Partial<PedidoDaVez> = {}): PedidoDaVez {
  return {
    id, status: 'paid', provider_transaction_id: `tx-${id}`, payment_method: 'card',
    total_amount: 120, customer_name: 'Fulana de Tal', event_id: 'ev', evento: 'Fogo & Fumaça',
    created_at: '2026-09-01T12:00:00Z', conferido_em: null, ultima_tentativa: null,
    ultimo_status: null, achado_anterior: null, marcado_antes: false, da_primeira_passada: false,
    na_janela: 3, nunca_conferidos: 3, primeira_passada_falta: 0, ...extra,
  };
}

type Registro = { id: string; status: string; achado: CodigoAchado | null; doResumo: boolean; daCasa: boolean; marcou: boolean };

function falso(opts: {
  lote: PedidoDaVez[];
  status: Record<string, string | Error>;
  reembolsos?: Record<string, number>;
  jaMarcados?: string[];
  resumo?: ResumoDaPrimeiraPassada;
  avisoFalha?: boolean;
  passoMs?: number;
}) {
  const consultas: string[] = [];
  const marcados: Array<{ id: string; primeira: boolean; motivo: string }> = [];
  const registros: Registro[] = [];
  const falhas: Array<{ id: string; motivo: string }> = [];
  const avisos: Aviso[] = [];
  let reaberto = 0;
  let relogio = 0;
  const d: Dependencias = {
    daVez: () => Promise.resolve(opts.lote),
    consultar: (p) => {
      consultas.push(p.id);
      relogio += opts.passoMs ?? 0;
      const s = opts.status[p.id] ?? '3';
      return s instanceof Error ? Promise.reject(s) : Promise.resolve(s);
    },
    reembolsoDaCasa: (id) => Promise.resolve(opts.reembolsos?.[id] ?? null),
    marcar: (p, achado, _st, primeira) => {
      if (opts.jaMarcados?.includes(p.id)) return Promise.resolve(false);
      marcados.push({ id: p.id, primeira, motivo: achado.motivo });
      return Promise.resolve(true);
    },
    registrar: (id, status, achado, doResumo, daCasa, marcou) => {
      registros.push({ id, status, achado, doResumo, daCasa, marcou });
      return Promise.resolve();
    },
    registrarFalha: (id, motivo) => { falhas.push({ id, motivo }); return Promise.resolve(); },
    avisar: (a) => { avisos.push(a); return Promise.resolve(!opts.avisoFalha); },
    fecharPrimeiraPassada: () => Promise.resolve(opts.resumo ?? { fechou: false }),
    reabrirResumo: () => { reaberto++; return Promise.resolve(); },
    agora: () => relogio,
    log: () => {},
  };
  return { d, consultas, marcados, registros, falhas, avisos, reaberto: () => reaberto };
}

const OPCOES = { tempoMaxMs: 90_000, falhasSeguidasMax: 5 };

Deno.test('códigos: 5, 13, 6 e 19 voltam atrás; 1, 3, 4, 7, 8, 15 não', () => {
  assertEquals(classificar('5')?.codigo, 'cancelado_ou_disputa');
  assertEquals(classificar('13')?.codigo, 'chargeback');
  assertEquals(classificar('6')?.codigo, 'estorno');
  assertEquals(classificar('19')?.codigo, 'em_devolucao');
  for (const s of ['1', '3', '4', '7', '8', '15', '']) assertEquals(classificar(s), null);
  // O motivo do estorno fica igual ao de antes (o bom dia e a OS-466 leem por ele).
  assertEquals(classificar('6')?.motivo, 'estorno detectado na SafeToPay');
  // O 5: o Marcel diz "Cancelado", a Safe2Pay "Em disputa". Texto neutro.
  assertEquals(classificar('5')?.motivo, 'venda cancelada ou em disputa na SafeToPay');
});

Deno.test('resposta do Marcel: com error ou sem status é falha, nunca conferência', () => {
  assertEquals(statusDaResposta({ aprovado: true, status: '3' } as never), '3');
  assertEquals(statusDaResposta({ status: 6 }), '6');
  assertThrows(() => statusDaResposta({ error: 'api_key_invalida' }), Error, 'erro_da_api');
  assertThrows(() => statusDaResposta({ error: 'sistema_inativo', status: '3' }), Error, 'erro_da_api: sistema_inativo (status 3)');
  assertThrows(() => statusDaResposta({ aprovado: false } as never), Error, 'sem_status');
  assertThrows(() => statusDaResposta({ status: '  ' }), Error, 'sem_status');
  assertThrows(() => statusDaResposta(null), Error, 'sem_status');
});

Deno.test('pedido novo com chargeback: marca e avisa uma vez', async () => {
  const f = falso({ lote: [pedido('a'), pedido('b')], status: { a: '13' } });
  const r = await rodada(f.d, OPCOES);
  assertEquals(f.marcados.map((m) => m.id), ['a']);
  assertEquals(f.avisos.length, 1);
  assert(f.avisos[0].titulo.startsWith('Chargeback de R$'));
  assertEquals(f.avisos[0].referencia, 'a');
  assertEquals(r.avisos, 1);
  assertEquals(f.registros, [
    { id: 'a', status: '13', achado: 'chargeback', doResumo: false, daCasa: false, marcou: true },
    { id: 'b', status: '3', achado: null, doResumo: false, daCasa: false, marcou: false },
  ]);
});

Deno.test('código 5: aviso neutro, "cancelada ou em disputa"', async () => {
  const f = falso({ lote: [pedido('c')], status: { c: '5' } });
  await rodada(f.d, OPCOES);
  assertEquals(f.marcados[0].motivo, 'venda cancelada ou em disputa na SafeToPay');
  assert(f.avisos[0].titulo.includes('cancelada ou em disputa'), f.avisos[0].titulo);
  assert(f.avisos[0].mensagem.includes('cancelada ou em disputa'));
});

Deno.test('pedido velho na 1ª passada: marca SEM aviso e com a marca da 1ª passada', async () => {
  const f = falso({ lote: [pedido('velho', { da_primeira_passada: true })], status: { velho: '5' } });
  const r = await rodada(f.d, OPCOES);
  assertEquals(f.marcados, [{ id: 'velho', primeira: true, motivo: 'venda cancelada ou em disputa na SafeToPay' }]);
  assertEquals(f.avisos.length, 0);
  assertEquals(r.marcados, 1);
  assertEquals(f.registros[0], { id: 'velho', status: '5', achado: 'cancelado_ou_disputa', doResumo: true, daCasa: false, marcou: true });
});

Deno.test('estorno de pedido com reembolso aprovado pela casa: sem marca e sem aviso', async () => {
  const f = falso({ lote: [pedido('r', { payment_method: 'pix' })], status: { r: '6' }, reembolsos: { r: 1021 } });
  const r = await rodada(f.d, OPCOES);
  assertEquals(f.marcados.length, 0);
  assertEquals(f.avisos.length, 0);
  assertEquals(r.estornos_da_casa, 1);
  assertEquals(f.registros[0], { id: 'r', status: '6', achado: 'estorno', doResumo: false, daCasa: true, marcou: false });
});

Deno.test('cancelada/disputa com reembolso da casa: não se explica pelo reembolso, marca e avisa', async () => {
  const f = falso({ lote: [pedido('c')], status: { c: '5' }, reembolsos: { c: 7 } });
  await rodada(f.d, OPCOES);
  assertEquals(f.marcados.length, 1);
  assertEquals(f.avisos.length, 1);
});

Deno.test('Pix devolvido sem reembolso no sistema: marca e avisa dizendo que pode ter sido a casa', async () => {
  const f = falso({ lote: [pedido('p', { payment_method: 'pix' })], status: { p: '6' } });
  await rodada(f.d, OPCOES);
  assertEquals(f.marcados.length, 1);
  assert(f.avisos[0].titulo.startsWith('Pix de R$'));
  assert(f.avisos[0].mensagem.includes('Se foi a casa'));
});

Deno.test('já marcado por outra rodada: não avisa de novo', async () => {
  const f = falso({ lote: [pedido('m')], status: { m: '6' }, jaMarcados: ['m'] });
  const r = await rodada(f.d, OPCOES);
  assertEquals(f.avisos.length, 0);
  assertEquals(r.marcados, 0);
  assertEquals(f.registros[0].achado, 'estorno');
});

Deno.test('marca tirada por alguém e o MESMO código de antes: não marca nem avisa de novo; código novo marca', async () => {
  const mesmo = pedido('x', { achado_anterior: 'estorno', ultimo_status: '6', marcado_antes: true, conferido_em: '2026-12-01T00:00:00Z' });
  const novo = pedido('y', { achado_anterior: 'cancelado_ou_disputa', ultimo_status: '5', marcado_antes: true, conferido_em: '2026-12-01T00:00:00Z' });
  const f = falso({ lote: [mesmo, novo], status: { x: '6', y: '13' } });
  const r = await rodada(f.d, OPCOES);
  assertEquals(r.repetidos, 1);
  assertEquals(f.marcados.map((m) => m.id), ['y']);
  assertEquals(f.avisos.length, 1);
  assertEquals(f.registros.find((g) => g.id === 'x'), { id: 'x', status: '6', achado: 'estorno', doResumo: false, daCasa: false, marcou: false });
});

Deno.test('sem resposta (erro, erro da API, sem status): grava a FALHA, nunca a conferência', async () => {
  const f = falso({
    lote: [pedido('x'), pedido('y'), pedido('z'), pedido('ok')],
    status: { x: new Error('timeout'), y: new Error('erro_da_api: api_key_invalida'), z: '' },
  });
  const r = await rodada(f.d, OPCOES);
  assertEquals(r.indefinidos, 3);
  assertEquals(r.verificados, 1);
  assertEquals(f.falhas.map((g) => g.id), ['x', 'y', 'z']);
  assertEquals(f.falhas[2].motivo, 'sem_status');
  assertEquals(f.registros, [{ id: 'ok', status: '3', achado: null, doResumo: false, daCasa: false, marcou: false }]);
  assertEquals(r.status_vistos, { '3': 1 });
});

Deno.test('pedidos que nunca respondem não travam a rodada seguinte: 4 falhas e o resto confere', async () => {
  // Na fila real, quem falhou vai para trás (ultima_tentativa); aqui, 4 falhas
  // seguidas não chegam a 5, a 5ª resposta zera a conta e a rodada segue.
  const lote = Array.from({ length: 10 }, (_, i) => pedido(`p${i}`));
  const status = { p0: new Error('t'), p1: new Error('t'), p2: new Error('t'), p3: new Error('t') };
  const f = falso({ lote, status });
  const r = await rodada(f.d, OPCOES);
  assert(!r.parou_por_falhas);
  assertEquals(r.verificados, 6);
  assertEquals(f.falhas.length, 4);
});

Deno.test('uma pergunta por pedido do lote, nunca mais que o lote', async () => {
  const lote = Array.from({ length: 60 }, (_, i) => pedido(`p${i}`));
  const f = falso({ lote, status: {} });
  const r = await rodada(f.d, OPCOES);
  assertEquals(f.consultas.length, 60);
  assertEquals(new Set(f.consultas).size, 60);
  assertEquals(r.verificados, 60);
  assertEquals(r.status_vistos, { '3': 60 });
});

Deno.test('tempo acabou: para de perguntar e o resto fica para a próxima rodada', async () => {
  const lote = Array.from({ length: 60 }, (_, i) => pedido(`p${i}`));
  const f = falso({ lote, status: {}, passoMs: 2_000 }); // cada consulta "leva" 2 s
  const r = await rodada(f.d, OPCOES);
  assert(r.parou_por_tempo);
  assertEquals(f.consultas.length, 46); // 0 s, 2 s, ... 90 s: a 47ª já passa de 90 s
  assertEquals(f.registros.length, 46);
});

Deno.test('Safe2Pay fora do ar: desiste depois de 5 falhas seguidas, cada uma gravada como falha', async () => {
  const lote = Array.from({ length: 60 }, (_, i) => pedido(`p${i}`));
  const status = Object.fromEntries(lote.map((p) => [p.id, new Error('erro_da_api: auth_indisponivel')]));
  const f = falso({ lote, status });
  const r = await rodada(f.d, OPCOES);
  assert(r.parou_por_falhas);
  assertEquals(f.consultas.length, 5);
  assertEquals(f.falhas.length, 5);
  assertEquals(f.registros.length, 0);
});

Deno.test('resumo da 1ª passada: um aviso só, diz quantas responderam e quantas não; se não sair, a trava reabre', async () => {
  const resumo: ResumoDaPrimeiraPassada = {
    fechou: true, falta: 4, conferidos: 912, quantos: 2, valor: 340,
    achados: [
      { order_id: 'a', achado: 'chargeback', status: '13', valor: 220, metodo: 'card', evento: 'Fogo & Fumaça', cliente: 'A' },
      { order_id: 'b', achado: 'estorno', status: '6', valor: 120, metodo: 'pix', evento: 'Samba do Nobre', cliente: 'B' },
    ],
  };
  const ok = falso({ lote: [], status: {}, resumo });
  const r1 = await rodada(ok.d, OPCOES);
  assertEquals(ok.avisos.length, 1);
  assertEquals(r1.resumo_primeira_passada, 'enviado');
  assert(ok.avisos[0].titulo.includes('2 vendas antigas'));
  assert(ok.avisos[0].mensagem.includes('912 vendas antigas com resposta da Safe2Pay'), ok.avisos[0].mensagem);
  assert(ok.avisos[0].mensagem.includes('4 ficaram SEM resposta'), ok.avisos[0].mensagem);
  assertEquals(ok.reaberto(), 0);

  const ruim = falso({ lote: [], status: {}, resumo, avisoFalha: true });
  const r2 = await rodada(ruim.d, OPCOES);
  assertEquals(r2.resumo_primeira_passada, 'falhou');
  assertEquals(ruim.reaberto(), 1);
});

Deno.test('repetido só quando a VIGIA marcou antes: estorno da casa antes, agora sem reembolso, marca e avisa', async () => {
  // Achado gravado sem marca (estorno da casa, ou bandeira posta por outra rotina): não é repetido.
  const semMarca = pedido('s', { achado_anterior: 'estorno', ultimo_status: '6', marcado_antes: false, payment_method: 'pix' });
  const f = falso({ lote: [semMarca], status: { s: '6' } });
  const r = await rodada(f.d, OPCOES);
  assertEquals(r.repetidos, 0);
  assertEquals(f.marcados.map((m) => m.id), ['s']);
  assertEquals(f.avisos.length, 1);
  assertEquals(f.registros[0].marcou, true);
});

Deno.test('resumo: fechou pelo prazo com vendas SEM resposta e nada voltou atrás entre as que responderam', () => {
  const a = avisoDoResumo({ fechou: true, falta: 322, conferidos: 672, quantos: 0, valor: 0, achados: [] });
  assert(!a.titulo.includes('vendas antigas conferidas, nada voltou atrás'), a.titulo);
  assert(a.titulo.includes('322 vendas antigas sem resposta da Safe2Pay'), a.titulo);
  assert(a.mensagem.includes('672 vendas antigas com resposta'), a.mensagem);
  assert(a.mensagem.includes('Das que responderam, nenhuma voltou atrás.'), a.mensagem);
  assert(a.mensagem.includes('322 ficaram SEM resposta'), a.mensagem);
});

Deno.test('resumo: nenhuma venda antiga respondeu (chave errada, Marcel fora): não diz que nada voltou atrás', () => {
  const a = avisoDoResumo({ fechou: true, falta: 994, conferidos: 0, quantos: 0, valor: 0, achados: [] });
  assert(a.titulo.includes('994 vendas antigas sem resposta da Safe2Pay'), a.titulo);
  assert(a.mensagem.startsWith('A 1ª passada NÃO teve resposta da Safe2Pay para nenhuma venda antiga.'), a.mensagem);
  assert(!a.mensagem.includes('Nenhuma voltou atrás') && !a.mensagem.includes('nenhuma voltou atrás'), a.mensagem);
  assert(a.mensagem.includes('994 ficaram SEM resposta'), a.mensagem);
});

Deno.test('resumo: todas responderam e nada voltou atrás; achados com e sem venda sem resposta', () => {
  const tudo = avisoDoResumo({ fechou: true, falta: 0, conferidos: 994, quantos: 0, valor: 0, achados: [] });
  assertEquals(tudo.titulo, 'Vigia de estornos: vendas antigas conferidas, nada voltou atrás');
  assert(tudo.mensagem.includes('Nenhuma voltou atrás.'), tudo.mensagem);
  const um = avisoDoResumo({ fechou: true, falta: 0, conferidos: 993, quantos: 1, valor: 1.12,
    achados: [{ order_id: 'a', achado: 'estorno', status: '6', valor: 1.12, metodo: 'pix', evento: 'TESTE', cliente: 'G' }] });
  assert(um.titulo.includes('1 venda antiga voltou atrás'), um.titulo);
  const doisEFalta = avisoDoResumo({ fechou: true, falta: 7, conferidos: 900, quantos: 2, valor: 340, achados: [] });
  assert(doisEFalta.titulo.includes('2 vendas antigas voltaram atrás') && doisEFalta.titulo.includes('7 vendas antigas sem resposta'), doisEFalta.titulo);
  assert(doisEFalta.titulo.length <= 120, `${doisEFalta.titulo.length}`);
});

Deno.test('textos cabem no que a gestão guarda (título 120, texto 400), mesmo com nomes compridos', () => {
  const comprido = 'X'.repeat(200);
  for (const st of ['5', '13', '6', '19']) {
    for (const metodo of ['pix', 'card']) {
      const a = avisoDoPedido(pedido('00000000-0000-4000-8000-000000000000', {
        customer_name: comprido, evento: comprido, payment_method: metodo, total_amount: 123456.78,
      }), classificar(st)!);
      assert(a.titulo.length <= 120, `${st}/${metodo} título ${a.titulo.length}`);
      assert(a.mensagem.length <= 400, `${st}/${metodo} texto ${a.mensagem.length}`);
      assert(a.mensagem.endsWith('Pedido 00000000-0000-4000-8000-000000000000.'), `${st}/${metodo} perdeu o pedido`);
      assert(!a.titulo.includes('—') && !a.mensagem.includes('—'), 'sem travessão');
    }
  }
  const r = avisoDoResumo({
    fechou: true, falta: 3, conferidos: 1800, quantos: 40, valor: 99999.99,
    achados: Array.from({ length: 40 }, (_, i) => ({
      order_id: `${i}`, achado: 'chargeback', status: '13', valor: 9999.99, metodo: 'card', evento: comprido, cliente: comprido,
    })),
  });
  assert(r.titulo.length <= 120 && r.mensagem.length <= 400, `resumo ${r.titulo.length}/${r.mensagem.length}`);
  assert(r.mensagem.endsWith('Daqui em diante, aviso um a um.'), r.mensagem);
});
