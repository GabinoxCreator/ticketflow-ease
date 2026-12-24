// marcel-process-card — cobrança no crédito pela API do Marcel.
//
// Dois modos:
//   · `quote: true`  → só cota: devolve o subtotal e as opções de parcelamento
//                      com a taxa de processamento já calculada. Nada é criado.
//   · sem `quote`    → cobra de verdade.
//
// A COTAÇÃO NÃO É LUXO: a documentação do Marcel é explícita que parcela abaixo
// de R$5 faz a API recusar a VENDA INTEIRA — não cair para menos vezes. Montar
// a lista de parcelas na tela por conta própria é entregar ao cliente uma opção
// que vai ser negada depois de ele já ter digitado o cartão.
//
// A taxa de processamento sai da tabela versionada no banco (`opcoes_parcelamento`),
// nunca de constante no código. Foi o defeito da rota antiga: mudar juro virava
// deploy.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { validateCPF, unformatCPF } from "../_shared/cpf.ts";
import { getTicketLimitForEvent, countTicketsForCpf } from "../_shared/event-ticket-limits.ts";
import { captureSaleTerms } from "../_shared/captureSaleTerms.ts";
import { resolverPreco, carrinhoAbsorve, reservarEstoque, devolverEstoque, desfazerPedidoDeLote, CarrinhoInvalido, temPassePermanente, tetoDeParcelas, parcelasSemJurosDoPedido, cartaoAbsorvidoAte, reservarProdutos, devolverProdutos, gravarItensDeProduto, linhasDeFace, eventoAVendaNoMarcel } from "../_shared/carrinhoMarcel.ts";
import { exigirUsuario, MesaInvalida } from "../_shared/mesaMarcel.ts";
import { limiteDeCobranca } from "../_shared/limiteDeCobranca.ts";
import { rateLimitResponse } from "../_shared/rateLimit.ts";
import { conflitosDeCpfPorDia, mensagemDoConflito } from "../_shared/umCpfPorDia.ts";
import { cobrarCredito } from "../_shared/marcel.ts";
import { validarNomePessoa, normalizarNomePessoa } from '../_shared/nomePessoa.ts';
import { bandeiraDoCartao } from '../_shared/bandeiraCartao.ts';
import { semEmailInterno } from '../_shared/emailInterno.ts';
import { motivoDaFalha } from '../_shared/motivoDaFalha.ts';
import { camposDaDuvida, registrarAprovacao, naoPerderAprovacao, emitirAprovado, sinalizarPagoSemEntrega } from '../_shared/dinheiroAprovado.ts';
import { tokenDoLink, lerLinkParaCompra, ehLinkJaEmUso, MSG_LINK_EM_PAGAMENTO, semEstoqueDoLink } from '../_shared/linkDeVenda.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const CARD_EXPIRATION_MINUTES = 20;
const MAX_PARCELAS = 10;   // teto da API do Marcel

const log = (step: string, d?: unknown) =>
  console.log(`[MARCEL-CARD] ${step}${d ? ` - ${JSON.stringify(d)}` : ''}`);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

interface OpcaoParcela {
  parcelas: number;
  total_cents: number;
  parcela_cents: number;
  taxa_pct: number;
  acrescimo_cents: number;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  let orderId: string | null = null;
  // Estoque já tirado da prateleira. Tem que voltar em TODA saída que não vira
  // venda — inclusive nas exceções lá do fim.
  let reservado: { lotId: string; quantity: number }[] = [];
  // Reserva de produto que ainda não virou linha de pedido (loja do produtor).
  let reservadoProd: { stockId: string; quantity: number }[] = [];
  // A cobrança saiu daqui: deste ponto em diante só a resposta de RECUSA encerra o pedido
  // e devolve a vaga. Erro nosso, demora ou aprovação, nunca (OS-551).
  let cobrancaNoAr = false;

  // A resposta de sempre para "não sabemos dizer agora": a tela leva o comprador para a
  // página do pedido, que confere sozinha, em vez de deixar ele tentar de novo.
  const naoConfirmado = () => json({
    indefinido: true,
    orderId,
    error: 'nao_confirmado',
    message: 'Não conseguimos confirmar o pagamento. Não tente de novo — vamos verificar e avisar.',
  }, 202);

  try {
    // CONTA OBRIGATÓRIA, inclusive para cotar (OS-269). Antes o login era
    // opcional e, sem ele, a cobrança seguia: o nosso checkout servia para
    // testar cartão em série. A tela só abre o pagamento com a pessoa logada
    // (EventDetails abre o login antes), então quem compra pelo site não muda
    // nada. Mesmo padrão das edges de mesa (`exigirUsuario`).
    const userId = await exigirUsuario(req);

    const body = await req.json();
    const { eventId, items, quote, installments, card, cartaoId, couponId,
            customerName, customerPhone } = body;
    // Quem só tem WhatsApp tem e-mail interno no Supabase: nunca gravar nem mandar ao gateway.
    const customerEmail = semEmailInterno(body.customerEmail);

    if (!eventId) return json({ error: 'Evento obrigatório' }, 400);

    // Publicado e pago pelo Marcel, antes de qualquer conta de preço.
    const event = await eventoAVendaNoMarcel(admin, eventId);

    // Link de venda (OS-405): com ele, lote, quantidade e preço saem do link, na cotação
    // e na cobrança; itens, produtos e cupom do corpo não entram.
    const linkToken = tokenDoLink(body.linkToken);
    const link = linkToken ? await lerLinkParaCompra(admin, linkToken, eventId) : null;
    const preco = await resolverPreco(admin, eventId, link ? null : items, 'card', link ? null : couponId,
      link ? null : { products: body.products, bundles: body.bundles }, link);
    // Em carrinho só de ingresso, as duas funções dão o mesmo que as antigas
    // (`produtorAbsorve` e `parcelasSemJurosDoCarrinho`).
    const absorve = carrinhoAbsorve(preco);
    const teto = tetoDeParcelas(preco.linhas, MAX_PARCELAS);
    const semJuros = parcelasSemJurosDoPedido(preco);
    const faceCents = Math.round(preco.subtotal * 100);

    /** Uma faixa da tabela versionada. `absorve` decide quem paga o custo. */
    const faixa = async (absorveEsta: boolean, ate: number): Promise<OpcaoParcela[]> => {
      const { data, error } = await admin.rpc('opcoes_parcelamento', {
        _face_cents: faceCents, _absorve: absorveEsta, _max_parcelas: ate,
      });
      if (error) throw error;
      return (data ?? []) as OpcaoParcela[];
    };

    // A lista pode ter DUAS faixas no mesmo pedido: o passe promocional do
    // rodeio sai a R$ 300 redondos em até 3x, e de 4x a 10x continua parcelando
    // com o juro por conta de quem parcela (Gabriel, 23/08).
    //
    // Antes só existiam os extremos, e a saída tinha sido travar o lote em 3x —
    // o que matava a venda de quem queria pagar em seis. Agora as duas faixas
    // vêm da MESMA tabela versionada, cada uma com o seu `absorve`.
    //
    // OS-426 (Gabriel, 12/11/2026): "sem taxa" (`modo_taxa = 'absorve'`) tira
    // SÓ a taxa de conveniência. O custo do cartão e o juro de parcela são
    // sempre do comprador, a não ser na faixa `parcelas_sem_juros` que o lote
    // combinou. Antes, lote 'absorve' sem faixa zerava o custo do cartão de 1x
    // a 10x, e esse custo saía de dentro do que a casa recebe.
    const absorvidoAte = cartaoAbsorvidoAte(semJuros, teto);
    let lista: OpcaoParcela[];
    try {
      if (absorvidoAte > 0 && absorvidoAte < teto) {
        const semJuro = (await faixa(true, absorvidoAte));
        const comJuro = (await faixa(false, teto)).filter((o) => o.parcelas > absorvidoAte);
        lista = [...semJuro, ...comJuro].sort((a, b) => a.parcelas - b.parcelas);
      } else {
        lista = await faixa(absorvidoAte >= teto, teto);
      }
    } catch (opcErr) {
      log('Falha ao montar parcelas', { opcErr });
      return json({ error: 'Não foi possível calcular o parcelamento.' }, 500);
    }

    // ---- Modo cotação: nada é criado ----------------------------------------
    if (quote) {
      return json({
        subtotal: preco.subtotal,
        totalFace: preco.totalFace,
        taxaAdministrativa: preco.taxaAdministrativa,
        desconto: preco.desconto,
        produtorAbsorve: absorve,
        // Até onde não há juro para o comprador. A tela marca essas opções.
        parcelasSemJuros: semJuros,
        // `options` no formato que a tela de cartão já consome hoje (installments
        // / total / perInstallment). Mantido em inglês de propósito: mudar o nome
        // exigiria mexer no componente do checkout, e o que não pode acontecer é
        // a tela receber um formato que não entende e cair no fallback de "só 1x"
        // — o cliente perderia o parcelamento sem ninguém perceber.
        options: lista.map((o) => ({
          installments: o.parcelas,
          total: o.total_cents / 100,
          perInstallment: o.parcela_cents / 100,
          // Extras nossos: a tela pode exibir a taxa em linha separada, como o
          // mercado faz ("taxa de processamento").
          processingFee: o.acrescimo_cents / 100,
          ratePct: Number(o.taxa_pct),
        })),
        // Mesma lista em português, para telas novas.
        opcoes: lista.map((o) => ({
          parcelas: o.parcelas,
          total: o.total_cents / 100,
          valorParcela: o.parcela_cents / 100,
          taxaProcessamento: o.acrescimo_cents / 100,
          taxaPct: Number(o.taxa_pct),
        })),
      });
    }

    // ---- Cobrança de verdade ------------------------------------------------
    // Limite de tentativas por conta e por endereço, ANTES de qualquer outra
    // conferência: tentativa com dado errado também conta (OS-269).
    const limite = await limiteDeCobranca(admin, req, userId, 'card');
    if (!limite.allowed) {
      log('Barrado pelo limite de tentativas', { userId, indisponivel: !!limite.unavailable });
      return rateLimitResponse(limite, corsHeaders);
    }

    // O checkout manda `customerCPF` (maiúsculo) há muito tempo; aceito as duas
    // grafias. Um campo que chega com nome ligeiramente diferente viraria CPF
    // vazio em silêncio, e a venda cairia num "CPF inválido" sem explicação.
    const cleanCPF = unformatCPF(body.customerCPF ?? body.customerCpf);
    if (!validateCPF(cleanCPF)) return json({ error: 'CPF inválido' }, 400);

    // Nome de gente, não CPF digitado no campo errado (caso real de 19/08).
    const erroNome = validarNomePessoa(customerName);
    if (erroNome) return json({ error: erroNome }, 400);
    const nomeLimpo = normalizarNomePessoa(customerName);
    if (!card && !cartaoId) return json({ error: 'Dados do cartão obrigatórios' }, 400);

    const n = Math.trunc(Number(installments) || 1);
    const escolhida = lista.find((o) => o.parcelas === n);
    if (!escolhida) {
      // Ou passou do teto, ou a parcela cairia abaixo de R$5. Devolvo as opções
      // válidas para a tela se corrigir sem o cliente digitar tudo de novo.
      return json({
        error: 'parcelamento_indisponivel',
        message: `Não é possível parcelar em ${n}x neste valor.`,
        opcoes: lista.map((o) => ({ parcelas: o.parcelas, total: o.total_cents / 100 })),
      }, 400);
    }

    const valorCobrado = escolhida.total_cents / 100;

    const ticketLimit = getTicketLimitForEvent(eventId);
    if (ticketLimit) {
      const jaTem = await countTicketsForCpf(admin, eventId, cleanCPF);
      const pedindo = preco.linhas.reduce((s, i) => s + i.quantity, 0);
      if (jaTem + pedindo > ticketLimit) {
        return json({ error: `Limite de ${ticketLimit} ingresso(s) por CPF neste evento.` }, 400);
      }
    }

    // Passe permanente exige aceite explícito (§4b do framework do Rodeio):
    // ao ser usado, o passe trava no CPF de quem entrou e não pode mais ser
    // transferido. Quem compra para a família precisa saber ANTES, não na
    // portaria. A tela mostra o aviso; aqui a regra é cumprida.
    if (temPassePermanente(preco.linhas) && body.passeAceito !== true) {
      return json({ error: 'Para comprar o passe permanente, é preciso aceitar as condições de uso.' }, 400);
    }

    // 1 ingresso por CPF em cada NOITE (trava anti-cambista do rodeio). Antes de
    // reservar: barrar depois de prender estoque daria ao cambista o poder de
    // esgotar o lote só tentando. Evento sem noites cadastradas passa liso.
    const conflitos = await conflitosDeCpfPorDia(admin, eventId, cleanCPF, preco.linhas);
    if (conflitos.length > 0) {
      log('Barrado por 1 CPF/dia', { conflitos });
      return json({ error: mensagemDoConflito(conflitos) }, 409);
    }

    // RESERVA ANTES DE CRIAR O PEDIDO. Sem isto, dois compradores levam o mesmo
    // último ingresso — e é justamente com o lote acabando que mais gente
    // compra ao mesmo tempo.
    reservado = await reservarEstoque(admin, preco.linhas, link ? semEstoqueDoLink : undefined);
    reservadoProd = await reservarProdutos(admin, preco.produtos);

    const { data: order, error: orderError } = await admin
      .from('orders')
      .insert({
        event_id: eventId,
        customer_name: nomeLimpo,
        customer_email: customerEmail,
        customer_phone: customerPhone || null,
        total_amount: valorCobrado,
        discount_amount: preco.desconto,
        coupon_id: preco.cupomId,
        service_fee_amount: preco.taxaAdministrativa,
        payment_method: 'card',
        status: 'pending',
        user_id: userId,
        customer_cpf: cleanCPF,
        expires_at: new Date(Date.now() + CARD_EXPIRATION_MINUTES * 60_000).toISOString(),
        // Só com link: sem ele a coluna nem vai no insert (OS-405).
        ...(link ? { link_de_venda_id: link.id } : {}),
      })
      .select().single();

    if (orderError || !order) {
      // Outra aba criou o pedido deste link primeiro (índice do "um uso").
      if (link && ehLinkJaEmUso(orderError)) throw new CarrinhoInvalido(MSG_LINK_EM_PAGAMENTO, 409);
      throw new Error('Erro ao criar pedido');
    }
    if (link) log('Compra por link de venda', { linkId: link.id, orderId: order.id });
    orderId = order.id;

    // Linhas de produto. Gravou, a reserva passa a ser do pedido: dali em
    // diante o banco devolve ou confirma o estoque conforme o pedido anda.
    if (!(await gravarItensDeProduto(admin, order.id, preco.produtos))) {
      await admin.from('orders').delete().eq('id', order.id);
      orderId = null;
      throw new Error('Erro ao reservar produtos');
    }
    reservadoProd = [];

    const ticketsToCreate = preco.linhas.flatMap((item) =>
      Array.from({ length: item.quantity }, () => ({
        event_id: eventId, order_id: order.id, lot_id: item.lotId,
        holder_name: nomeLimpo, holder_email: customerEmail,
        holder_phone: customerPhone || null, user_id: userId, status: 'pending',
      })),
    );
    // Pedido só de produto não tem ingresso: nada a inserir.
    const { error: ticketsError } = ticketsToCreate.length > 0
      ? await admin.from('tickets').insert(ticketsToCreate)
      : { error: null };
    if (ticketsError) {
      // Apagar o pedido leva as linhas de produto junto, e a reserva delas
      // volta pelo gatilho de exclusão.
      await admin.from('orders').delete().eq('id', order.id);
      orderId = null;
      throw new Error('Erro ao reservar ingressos');
    }
    // A partir daqui o pedido existe e é dele o estoque: quem devolve, se a
    // cobrança não passar, é `desfazerPedidoDeLote`.

    // FACE, PARCELAS E BANDEIRA, ANTES DA COBRANÇA (OS-551). Gravava depois da
    // aprovação: cobrança que demorava a responder e era confirmada mais tarde
    // pela conferência automática ficava sem face, e a conta do produtor caía no
    // total do pedido, com o acréscimo do cartão dentro. O Pix já grava assim, na
    // criação do pedido; linha de face em pedido que não foi pago não entra em
    // conta nenhuma.
    //
    // A bandeira não vem na resposta da Safe2Pay, mas os primeiros dígitos do
    // cartão já dizem qual é — e é o que o motor de repasse precisa para saber
    // o custo real da venda. Só o NOME sai daqui; nada do número é guardado.
    // Sem isto, cada venda passava com a bandeira vazia, e o framework marca
    // esse dado como irrecuperável depois do fato.
    const bandeira = card ? bandeiraDoCartao((card as { number?: string }).number) : null;

    // ⚠️ O modo gravado é o DESTA venda, não o do lote.
    //
    // Com faixa mista, "absorve" só vale até a parcela combinada: o passe sai a
    // R$ 300 em até 3x (produtor absorve) e a R$ 351,17 em 10x (o comprador
    // paga). Copiar o `modo_taxa` do lote gravaria 'absorve' na venda de 10x, e
    // o motor de repasse descontaria do produtor um custo que o cliente já
    // pagou — erro que só apareceria no fechamento, com a venda feita.
    // OS-426: sem faixa (`absorvidoAte` = 0) o comprador pagou o cartão
    // em qualquer parcela, então a linha grava 'cliente_paga' mesmo em lote
    // "sem taxa". A taxa de conveniência absorvida vai à parte, em
    // `taxa_absorvida_pct` (linhasDeFace), e é ela que o repasse desconta.
    const clientePagouOJuro = n > absorvidoAte;
    await captureSaleTerms(admin, order.id,
      linhasDeFace(preco, (i) => (clientePagouOJuro ? 'cliente_paga' : i.modoTaxa)),
      { installments: n, brandRaw: bandeira, provider: 'marcel', method: 'card',
        parcelasSemJuros: semJuros });

    log('Cobrando', { orderId: order.id, parcelas: n, valor: valorCobrado });

    let prov;
    cobrancaNoAr = true;
    try {
      prov = await cobrarCredito({
        amount: valorCobrado,
        parcelas: n,
        description: `${event.title}`.slice(0, 120),
        // purchaseId = id do pedido. Sem ele o /reconcile não acha a venda, e
        // pedido em dúvida fica em dúvida para sempre.
        purchaseId: order.id,
        card, cartaoId,
        customer: { name: nomeLimpo, cpf: cleanCPF, email: customerEmail || undefined },
      });
    } catch (err) {
      // ⚠️ Timeout ou 500 NÃO é recusa: a cobrança PODE ter passado. Refazer às
      // cegas cobra o cliente duas vezes. Deixo o pedido PENDENTE de propósito e
      // devolvo "indefinido" — quem resolve é a reconciliação pelo purchaseId,
      // nunca uma segunda tentativa automática. Se ninguém souber dizer até o
      // prazo do pedido acabar, a `expire-pending-orders` leva o caso para a casa.
      log('Falha de comunicação — pedido fica pendente para reconciliar', {
        orderId: order.id, msg: err instanceof Error ? err.message : String(err),
      });
      await admin.from('orders').update(camposDaDuvida(err))
        .eq('id', order.id).eq('status', 'pending');
      return naoConfirmado();
    }

    // Recusa chega com HTTP 200: a decisão é pelo campo `aprovado`, sempre.
    if (!prov?.aprovado) {
      log('Recusado', { orderId: order.id, msg: prov?.message, error: prov?.error });
      // Encerra o pedido, devolve o ingresso para a prateleira e mata os tickets.
      // Sem isto, cada cartão recusado come uma unidade do estoque para sempre —
      // e cartão recusado é rotina, não exceção.
      await desfazerPedidoDeLote(admin, order.id, reservado, {
        // A recusa TAMBÉM vem com transactionId, e jogá-lo fora quebra duas coisas:
        // o princípio de não descartar dado de transação, e a possibilidade de
        // conferir depois uma recusa duvidosa.
        ...(prov?.transactionId ? {
          provider_transaction_id: String(prov.transactionId),
          provider_authorization_code: prov.authorizationCode ?? null,
        } : {}),
        // ⚠️ O MOTIVO DA RECUSA. Descoberto na marra em 18/08: uma cliente
        // (Ana Paula) teve o cartão recusado 6 vezes seguidas e ninguém
        // conseguiu dizer POR QUÊ — se foi falta de limite, cartão bloqueado,
        // antifraude ou erro nosso. Vai JUNTO com o `failed`, com ou sem
        // transactionId: a recusa que vem sem transação (dado do cartão,
        // antifraude) ficava muda — 10 assim na semana de 16/09.
        mp_status_detail: motivoDaFalha('recusa', { codigo: prov?.error, mensagem: prov?.message, http: prov?.http }),
      });
      return json({
        aprovado: false,
        status: 'rejected',
        orderId: order.id,
        // A tela mostra `error` como mensagem, então ele precisa ser texto
        // legível — não um código técnico que o comprador não entende.
        error: prov?.message ?? 'Pagamento recusado. Tente outro cartão.',
        message: prov?.message ?? 'Pagamento recusado. Tente outro cartão.',
        ...(prov?.opcoes ? { opcoes: prov.opcoes } : {}),
      }, 200);
    }

    // APROVADO (OS-551). Antes, se a emissão desse erro aqui, o `catch` geral marcava o
    // pedido como `failed` e devolvia o ingresso: cliente cobrado, sem ingresso, e
    // convidado a tentar de novo. Agora a prova da aprovação fica gravada primeiro, e o que
    // não sair nesta chamada a `marcel-reconcile` emite na rodada do minuto seguinte.
    const paymentId = String(prov.transactionId ?? order.id);
    const gravada = await registrarAprovacao(admin, order.id, prov);
    const emissao = await emitirAprovado(admin, {
      orderId: order.id, paymentId, source: 'marcel-process-card',
    });

    if (emissao.situacao === 'falhou') {
      if (!gravada) {
        await naoPerderAprovacao(admin, { orderId: order.id, valor: valorCobrado, prov, source: 'marcel-process-card' });
      }
      return naoConfirmado();
    }

    if (emissao.situacao === 'recusada') {
      // Pagou e a função do banco não promove (pedido encerrado no meio, ou sem ingresso).
      log('Pago mas promoção recusada', { orderId: order.id, emissao });
      await sinalizarPagoSemEntrega(admin, {
        orderId: order.id, paymentId, valor: valorCobrado,
        situacao: emissao.estava ?? 'pending', source: 'marcel-process-card',
      });
      return json({ aprovado: true, orderId: order.id, promovido: false, erro: 'pedido_inconsistente' }, 409);
    }

    log('Aprovado', { orderId: order.id, autorizacao: prov.authorizationCode });
    return json({
      aprovado: true,
      // `status:'approved'` é o campo que a TELA lê para liberar. Sem ele, o
      // checkout cai no ramo de erro mesmo com o pagamento aprovado — o cliente
      // pagaria, veria "não aprovado" e tentaria de novo, pagando duas vezes.
      // Pego em auditoria lendo o componente contra a resposta da função.
      status: 'approved',
      orderId: order.id,
      parcelas: n,
      total: valorCobrado,
      authorizationCode: prov.authorizationCode ?? null,
    });

  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // Quebrou com a cobrança no ar: não desfaz nada. O pedido segue pendente e quem
    // resolve é a conferência automática.
    if (cobrancaNoAr) {
      log('Erro com a cobrança no ar: pedido fica pendente', { orderId, msg });
      return naoConfirmado();
    }

    if (orderId) {
      // O pedido existe e não houve cobrança: encerra e só então devolve a vaga.
      await desfazerPedidoDeLote(admin, orderId, reservado, {
        mp_status_detail: motivoDaFalha('erro', { mensagem: msg }),
      });
    } else {
      await devolverEstoque(admin, reservado);
    }
    await devolverProdutos(admin, reservadoProd);

    // Sem conta (ou sessão vencida): nada foi reservado nem criado ainda.
    if (e instanceof MesaInvalida) {
      return json({ error: e.code, message: 'Entre na sua conta para pagar.' }, e.status);
    }
    if (e instanceof CarrinhoInvalido) return json({ error: e.message }, e.status);
    log('Erro', { msg });
    return json({ error: e instanceof Error ? e.message : 'Erro ao processar' }, 500);
  }
});
