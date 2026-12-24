// marcel-create-pix — cria o pedido e a cobrança PIX na API do Marcel.
//
// Gêmea da create-mercadopago-pix: mesma disciplina de preço server-side, mesma
// reserva de estoque, mesma captura da venda. O que muda é o provedor.
//
// ⚠️ ESTA FUNÇÃO NÃO APROVA NADA. Ela cria a cobrança e devolve o código para o
// cliente pagar. Quem libera a venda é a `marcel-check-pix`, e só quando a API
// devolver status "3" — a própria documentação do Marcel destaca isso como a
// armadilha nº 1: `aprovado:true` aqui significa "cobrança criada", não "paga".
//
// PIX NÃO TEM TAXA DE PROCESSAMENTO (decisão do Gabriel, 17/08): o cliente paga
// o ingresso + a taxa administrativa, e nada mais. O custo do cartão só entra no
// crédito.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { validateCPF, unformatCPF } from "../_shared/cpf.ts";
import { getTicketLimitForEvent, countTicketsForCpf } from "../_shared/event-ticket-limits.ts";
import { captureSaleTerms } from "../_shared/captureSaleTerms.ts";
import { criarPix, telefoneParaMarcel, MarcelIndisponivel, type RespostaPix } from "../_shared/marcel.ts";
import { motivoDaFalha, motivoSemResposta } from "../_shared/motivoDaFalha.ts";
import { avisarPixFalhando, motivoSemCobranca } from "../_shared/pixQueNaoNasce.ts";
import { resolverPreco, reservarEstoque, devolverEstoque, desfazerPedidoDeLote, CarrinhoInvalido, temPassePermanente, reservarProdutos, devolverProdutos, gravarItensDeProduto, linhasDeFace, eventoAVendaNoMarcel } from "../_shared/carrinhoMarcel.ts";
import { exigirUsuario, MesaInvalida } from "../_shared/mesaMarcel.ts";
import { limiteDeCobranca } from "../_shared/limiteDeCobranca.ts";
import { rateLimitResponse } from "../_shared/rateLimit.ts";
import { conflitosDeCpfPorDia, mensagemDoConflito } from "../_shared/umCpfPorDia.ts";
import { validarNomePessoa, normalizarNomePessoa } from '../_shared/nomePessoa.ts';
import { semEmailInterno } from '../_shared/emailInterno.ts';
import { tokenDoLink, lerLinkParaCompra, ehLinkJaEmUso, MSG_LINK_EM_PAGAMENTO, semEstoqueDoLink } from '../_shared/linkDeVenda.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// A cobrança do Marcel expira em 1h. Seguro o pedido por menos para o estoque
// voltar antes: ingresso preso é venda perdida.
const PIX_EXPIRATION_MINUTES = 30;

const log = (step: string, d?: unknown) =>
  console.log(`[MARCEL-CREATE-PIX] ${step}${d ? ` - ${JSON.stringify(d)}` : ''}`);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const admin = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  let orderId: string | null = null;
  let reservado: { lotId: string; quantity: number }[] = [];
  // Reserva de produto que ainda não virou linha de pedido (loja do produtor).
  let reservadoProd: { stockId: string; quantity: number }[] = [];
  // Preenchido quando a chamada ao provedor não completou (OS-551).
  let semResposta: string | null = null;

  try {
    // CONTA OBRIGATÓRIA (OS-269). Antes o login era opcional e, sem ele, o PIX
    // saía com o pedido sem dono e segurando ingresso por 30 minutos. A tela só
    // abre o pagamento com a pessoa logada, então quem compra pelo site não
    // muda nada. Mesmo padrão das edges de mesa (`exigirUsuario`).
    const userId = await exigirUsuario(req);

    const body = await req.json();
    const { eventId, items, customerName, customerPhone } = body;
    // Quem só tem WhatsApp tem e-mail interno no Supabase: nunca gravar nem mandar ao gateway.
    const customerEmail = semEmailInterno(body.customerEmail);

    // Link de venda (OS-405): com ele, o carrinho é o gravado no link (lerLinkParaCompra).
    const linkToken = tokenDoLink(body.linkToken);

    // Carrinho pode ser só de produto (camiseta para quem já tem o convite):
    // vale ter lote, produto ou combo. Vazio de tudo é que não vale.
    const temAlgo = !!linkToken
      || (Array.isArray(items) && items.length > 0)
      || (Array.isArray(body.products) && body.products.length > 0)
      || (Array.isArray(body.bundles) && body.bundles.length > 0);
    if (!eventId || !temAlgo) {
      return json({ error: 'Dados incompletos' }, 400);
    }

    // Publicado e pago pelo Marcel. Antes esta edge lia o status e não usava.
    const event = await eventoAVendaNoMarcel(admin, eventId);

    // Limite de tentativas por conta e por endereço, antes das outras
    // conferências: tentativa com dado errado também conta (OS-269).
    const limite = await limiteDeCobranca(admin, req, userId, 'pix');
    if (!limite.allowed) {
      log('Barrado pelo limite de tentativas', { userId, indisponivel: !!limite.unavailable });
      return rateLimitResponse(limite, corsHeaders);
    }

    // O checkout manda `customerCPF` (maiúsculo) há muito tempo; aceito as duas
    // grafias para não depender de mexer no modal em produção — e porque um
    // campo que chega com nome ligeiramente diferente vira CPF vazio silencioso.
    const cleanCPF = unformatCPF(body.customerCPF ?? body.customerCpf);
    if (!validateCPF(cleanCPF)) return json({ error: 'CPF inválido' }, 400);

    // Nome de gente, não CPF digitado no campo errado (caso real de 19/08).
    const erroNome = validarNomePessoa(customerName);
    if (erroNome) return json({ error: erroNome }, 400);
    const nomeLimpo = normalizarNomePessoa(customerName);

    // PREÇO VEM DO BANCO, pela mesma função que o cartão usa. Manter a conta
    // duplicada aqui foi o que deixou esta edge sem tratar cupom na 1ª versão:
    // o cliente via o desconto na tela e era cobrado o valor cheio.
    // Com link: lote, quantidade e preço saem do link; itens, produtos e cupom do corpo
    // não entram (OS-405).
    const link = linkToken ? await lerLinkParaCompra(admin, linkToken, eventId) : null;
    const preco = await resolverPreco(admin, eventId, link ? null : items, 'pix', link ? null : body.couponId,
      link ? null : { products: body.products, bundles: body.bundles }, link);
    const lineItems = preco.linhas;
    if (link) log('Compra por link de venda', { linkId: link.id });

    // Trava "1 ingresso por CPF" nos eventos que a exigem, ANTES de reservar.
    const ticketLimit = getTicketLimitForEvent(eventId);
    if (ticketLimit) {
      const jaTem = await countTicketsForCpf(admin, eventId, cleanCPF);
      const pedindo = lineItems.reduce((s, i) => s + i.quantity, 0);
      if (jaTem + pedindo > ticketLimit) {
        return json({ error: `Limite de ${ticketLimit} ingresso(s) por CPF neste evento.` }, 400);
      }
    }

    // Passe permanente exige aceite explícito (§4b do framework do Rodeio):
    // ao ser usado, o passe trava no CPF de quem entrou e não pode mais ser
    // transferido. Quem compra para a família precisa saber ANTES, não na
    // portaria. A tela mostra o aviso; aqui a regra é cumprida.
    if (temPassePermanente(lineItems) && body.passeAceito !== true) {
      return json({ error: 'Para comprar o passe permanente, é preciso aceitar as condições de uso.' }, 400);
    }

    // 1 ingresso por CPF em cada NOITE (trava anti-cambista do rodeio). Fica
    // ANTES de reservar: barrar depois de prender estoque daria ao cambista o
    // poder de esgotar o lote só tentando. Em evento sem noites cadastradas
    // isto não devolve nada e a venda segue igual a hoje.
    const conflitos = await conflitosDeCpfPorDia(admin, eventId, cleanCPF, lineItems);
    if (conflitos.length > 0) {
      log('Barrado por 1 CPF/dia', { conflitos });
      return json({ error: mensagemDoConflito(conflitos) }, 409);
    }

    // PIX: sem taxa de processamento (decisão do Gabriel, 17/08). O subtotal já
    // é face − desconto + taxa administrativa.
    const serviceFee = preco.taxaAdministrativa;
    const finalAmount = preco.subtotal;

    // RESERVA ANTES DE CRIAR O PEDIDO. Sem isto dois compradores levam o mesmo
    // último ingresso — e é com o lote acabando que mais gente compra junto.
    reservado = await reservarEstoque(admin, lineItems, link ? semEstoqueDoLink : undefined);
    reservadoProd = await reservarProdutos(admin, preco.produtos);

    const expiresAtIso = new Date(Date.now() + PIX_EXPIRATION_MINUTES * 60_000).toISOString();

    const { data: order, error: orderError } = await admin
      .from('orders')
      .insert({
        event_id: eventId,
        customer_name: nomeLimpo,
        customer_email: customerEmail,
        customer_phone: customerPhone || null,
        total_amount: finalAmount,
        discount_amount: preco.desconto,
        coupon_id: preco.cupomId,
        service_fee_amount: serviceFee,
        payment_method: 'pix',
        status: 'pending',
        user_id: userId,
        customer_cpf: cleanCPF,
        expires_at: expiresAtIso,
        // Só com link: sem ele a coluna nem vai no insert (OS-405).
        ...(link ? { link_de_venda_id: link.id } : {}),
      })
      .select().single();

    if (orderError || !order) {
      log('Falha ao criar pedido', { orderError });
      // Outra aba criou o pedido deste link primeiro (índice do "um uso").
      if (link && ehLinkJaEmUso(orderError)) throw new CarrinhoInvalido(MSG_LINK_EM_PAGAMENTO, 409);
      throw new Error('Erro ao criar pedido');
    }
    orderId = order.id;
    log('Pedido criado', { orderId });

    // Linhas de produto. Gravou, a reserva passa a ser do pedido: dali em
    // diante o banco devolve ou confirma o estoque conforme o pedido anda.
    if (!(await gravarItensDeProduto(admin, order.id, preco.produtos))) {
      await admin.from('orders').delete().eq('id', order.id);
      orderId = null;
      throw new Error('Erro ao reservar produtos');
    }
    reservadoProd = [];

    const ticketsToCreate = lineItems.flatMap((item) =>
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
      log('Falha ao criar tickets', { ticketsError });
      // Apagar o pedido leva as linhas de produto junto, e a reserva delas
      // volta pelo gatilho de exclusão.
      await admin.from('orders').delete().eq('id', order.id);
      orderId = null;
      throw new Error('Erro ao reservar ingressos');
    }

    // O que o sistema jogava fora. PIX não tem parcela nem bandeira, mas grava
    // igual (installments=1): se só o cartão gravasse, a conferência de
    // completude acusaria buraco para sempre num evento onde PIX é maioria.
    // Ingresso e produto na mesma tabela de face: é o que faz o produto entrar
    // no repasse do produtor pela fórmula que já existe.
    await captureSaleTerms(admin, order.id,
      linhasDeFace(preco),
      { installments: 1, brandRaw: null, provider: 'marcel', method: 'pix' });

    // purchaseId = id do pedido. É por ele que o /reconcile acha a venda depois
    // de uma queda de rede — sem isso, pedido em dúvida fica em dúvida para sempre.
    let prov: RespostaPix;
    try {
      prov = await criarPix({
        amount: finalAmount,
        description: `${event.title}`.slice(0, 120),
        purchaseId: order.id,
        customer: {
          name: nomeLimpo, cpf: cleanCPF,
          email: customerEmail || undefined,
          // Sem o código do país: com 13 dígitos a API RECUSA a cobrança.
          phone: telefoneParaMarcel(customerPhone),
        },
      });
    } catch (e) {
      semResposta = motivoSemResposta(e);
      throw e;
    }

    if (!prov?.transactionId || !prov?.pixCode) {
      log('Marcel não devolveu cobrança', { erro: prov?.error, msg: prov?.message });
      // Sem cobrança não há o que pagar: guarda o motivo, devolve o estoque e mata os
      // tickets, em vez de deixar ingresso preso num pedido que nunca será pago.
      await desfazerPedidoDeLote(admin, order.id, reservado, { mp_status_detail: motivoSemCobranca(prov) });
      await avisarPixFalhando(admin);
      return json({ error: 'Não foi possível gerar o PIX. Tente novamente.' }, 502);
    }

    // Grava o id da transação E o código do PIX. Os dois importam:
    //  · sem o id, a varredura não sabe o que perguntar ao provedor;
    //  · sem o código, o cliente que trocar de aparelho ou limpar o navegador
    //    perde o QR de um pedido que já reservou ingresso dele — o rascunho
    //    local não atravessa dispositivo. A rota antiga (confra-create-pix) já
    //    gravava `provider_pix_code`; esta tinha deixado de gravar (18/08).
    const { error: updErr } = await admin.from('orders')
      .update({
        provider_transaction_id: String(prov.transactionId),
        provider_pix_code: prov.pixCode,
      })
      .eq('id', order.id);

    if (updErr) {
      // O cliente vai receber o código e pode pagar. Se o id não ficou gravado,
      // o pedido some do radar da varredura — por isso isto NÃO pode passar em
      // silêncio. A varredura ainda consegue achar a venda pelo purchaseId (o
      // próprio id do pedido), que é justamente por isso que ele vai em toda
      // cobrança; o log aqui é o que permite descobrir que isso aconteceu.
      log('FALHA AO GRAVAR O ID DA TRANSAÇÃO — pedido depende do purchaseId', {
        orderId: order.id, transactionId: prov.transactionId, erro: updErr.message,
      });
    }

    log('PIX criado', { orderId: order.id, transactionId: prov.transactionId });

    return json({
      orderId: order.id,
      pixCode: prov.pixCode,
      // NÃO devolvo "aprovado": o front não pode nem cogitar liberar aqui.
      expiresAt: expiresAtIso,
      amount: finalAmount,
      serviceFee,
    }, 201);

  } catch (e) {
    if (orderId) {
      // Quebrou com o pedido já criado e antes de o cliente receber um código: não há o que
      // pagar. Guarda o motivo, devolve o lugar e cancela os ingressos (antes o pedido morria
      // calado e os ingressos ficavam pendentes para sempre, OS-551).
      await desfazerPedidoDeLote(admin, orderId, reservado, {
        mp_status_detail: semResposta
          ?? motivoDaFalha('erro', { mensagem: e instanceof Error ? e.message : String(e) }),
      });
      await avisarPixFalhando(admin);
    } else {
      // Ainda sem pedido (ou ele acabou de ser apagado): devolve o que estiver reservado.
      await devolverEstoque(admin, reservado);
    }
    await devolverProdutos(admin, reservadoProd);

    // Sem conta (ou sessão vencida): nada foi reservado nem criado ainda.
    if (e instanceof MesaInvalida) {
      return json({ error: e.code, message: 'Entre na sua conta para pagar.' }, e.status);
    }
    // Carrinho inválido (lote de outro evento, lote inativo, sem estoque) é erro
    // do pedido, não falha do sistema — devolve a mensagem que explica o motivo.
    if (e instanceof CarrinhoInvalido) {
      return json({ error: e.message }, e.status);
    }
    if (e instanceof MarcelIndisponivel) {
      log('Integração não configurada', { msg: e.message });
      return json({ error: 'Pagamento indisponível no momento.' }, 503);
    }
    log('Erro', { msg: e instanceof Error ? e.message : String(e) });
    return json({ error: e instanceof Error ? e.message : 'Erro ao processar' }, 500);
  }
});
