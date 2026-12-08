-- ============================================================================
-- OS-471 · Vigia de estornos e contestações confere TODAS as vendas online (02/12/2026)
--
-- POR QUE EXISTE: a `marcel-vigia-estornos` (de hora em hora) perguntava à
-- Safe2Pay só pelos 60 pedidos pagos MAIS NOVOS do site inteiro. Em 30/11, 55
-- desses 60 eram retiradas grátis de R$ 0 (que nem passam pela Safe2Pay) e 875
-- das 880 vendas online de 90 dias nunca eram conferidas. Prova real: dos 6 Pix
-- do Quintal devolvidos em 27/11, só os 2 mais novos viraram alerta.
--
-- O QUE ISTO CRIA (nada muda em `orders`, nenhuma coluna nova lá):
--   1. `vigia_estornos_conferencias`: uma linha por pedido que a vigia já tentou
--      conferir: a última conferência COM RESPOSTA (`conferido_em`, `ultimo_status`)
--      e a última tentativa que FALHOU (`falhou_em`, `ultimo_erro`). É o rodízio:
--      a vigia pergunta primeiro por quem nunca foi tentado (o mais novo antes) e
--      depois por quem foi tentado há mais tempo. Pedido que não responde vai para
--      trás como os outros (não trava a fila) e continua contando como NÃO
--      conferido. Toda venda da janela passa pela vigia em ceil(vendas / lote)
--      rodadas.
--   2. `vigia_estornos_estado`: uma linha só. `inicio` = a hora em que esta
--      migration foi aplicada. Decisão do Gabriel de 01/12 ("Um resumo só"): na
--      PRIMEIRA passada, o pedido criado antes do início que voltar atrás é
--      marcado para análise SEM aviso um a um, e vai UM resumo quando a passada
--      terminar (`resumo_enviado_em`). Depois, aviso normal por pedido.
--   3. Funções só para a edge (service_role):
--      · `vigia_estornos_elegiveis(dias_pix, dias_cartao)`: quem a vigia confere;
--      · `vigia_estornos_da_vez(dias_pix, dias_cartao, limite)`: o lote da rodada,
--        com os números da fila;
--      · `vigia_estornos_registrar(...)`: grava uma conferência com resposta;
--      · `vigia_estornos_registrar_falha(...)`: grava uma tentativa sem resposta;
--      · `vigia_estornos_fechar_primeira_passada(...)`: fecha a 1ª passada uma
--        vez só e devolve a lista para o resumo.
--
-- QUEM A VIGIA CONFERE (a mesma régua da `marcel-reconcile`, OS-245):
--   pedido `paid`, `sale_origin = 'online'`, `total_amount > 0`, com o número da
--   transação da Safe2Pay (`provider_transaction_id`), de evento cobrado pelo
--   Marcel, sem `review_status` (pedido já marcado não é reavaliado, como antes),
--   dentro da janela (dias do Pix e dias do cartão vêm da edge).
--   Fica FORA, como deve: cortesia e retirada de R$ 0, venda manual, maquininha,
--   totem, evento do Mercado Pago.
--
-- NADA AQUI MARCA PEDIDO NEM AVISA NINGUÉM: quem marca e avisa é a edge. Estas
-- tabelas não têm gatilho e não são lidas por tela nenhuma.
--
-- Ordem de subida: ESTA MIGRATION ANTES da edge `marcel-vigia-estornos`. A edge
-- nova chama `vigia_estornos_da_vez`; sem a função, ela responde 500 e não
-- confere nada até a migration subir.
--
-- Como voltar atrás: redeploy da edge anterior (que não usa nada daqui) e
--   drop function if exists public.vigia_estornos_fechar_primeira_passada(integer, integer, interval);
--   drop function if exists public.vigia_estornos_registrar_falha(uuid, text);
--   drop function if exists public.vigia_estornos_registrar(uuid, text, text, boolean, boolean, boolean);
--   drop function if exists public.vigia_estornos_da_vez(integer, integer, integer);
--   drop function if exists public.vigia_estornos_elegiveis(integer, integer);
--   drop table if exists public.vigia_estornos_conferencias;
--   drop table if exists public.vigia_estornos_estado;
-- As marcas que a vigia já pôs em `orders.review_status` ficam (são análise humana).
-- ⚠️ Edge revertida e as tabelas MANTIDAS: antes de subir a edge nova de novo,
-- semanas depois, rodar o `drop` acima e esta migration de novo (ou pôr `inicio`
-- = agora em `vigia_estornos_estado`, com `resumo_enviado_em` nulo). Senão toda
-- venda feita no meio vira "nova" e avisa um a um, fora da decisão de 01/12.
-- ============================================================================

create table if not exists public.vigia_estornos_conferencias (
  -- Sem chave estrangeira para `orders` de propósito: criar a FK trava `orders`
  -- por um instante na subida, e pedido nunca é apagado (não há o que cascatear).
  order_id        uuid primary key,
  -- Primeira tentativa (com ou sem resposta).
  primeira_em     timestamptz not null default now(),
  -- Última conferência COM resposta da Safe2Pay (status de verdade). Nulo =
  -- nunca respondeu: o pedido segue "não conferido" (e na 1ª passada).
  conferido_em    timestamptz,
  vezes           integer not null default 0 check (vezes >= 0),
  -- O status que a Safe2Pay devolveu na última conferência com resposta
  -- ('3' pago, '5', '6', '13'...). Serve para aprender o que chega.
  ultimo_status   text,
  -- Última tentativa SEM resposta (tempo, rede, erro da API, resposta sem status).
  falhou_em       timestamptz,
  falhas          integer not null default 0 check (falhas >= 0),
  ultimo_erro     text,
  -- O que voltou atrás, quando voltou: 'cancelado_ou_disputa' (5), 'chargeback'
  -- (13), 'estorno' (6), 'em_devolucao' (19). Fica gravado mesmo se a marca sair.
  achado          text check (achado is null or achado in ('cancelado_ou_disputa','chargeback','estorno','em_devolucao')),
  achado_em       timestamptz,
  -- Quando a vigia pôs a bandeira neste pedido (a última vez). Só quem a vigia
  -- marcou pode virar "repetido" (marca tirada por alguém, mesmo código).
  marcado_em      timestamptz,
  -- Achado da 1ª passada (registro; o resumo lê a própria marca do pedido).
  do_resumo       boolean not null default false,
  -- Estorno que a própria casa fez (reembolso aprovado ou pago no sistema):
  -- não é contestação, não marca e não avisa.
  estorno_da_casa boolean not null default false
);

comment on table public.vigia_estornos_conferencias is
  'OS-471: rodízio da marcel-vigia-estornos. Uma linha por pedido tentado na Safe2Pay (última conferência com resposta, última falha, o que voltou atrás). Só a edge escreve (service_role).';

create table if not exists public.vigia_estornos_estado (
  id                smallint primary key default 1 check (id = 1),
  inicio            timestamptz not null default now(),
  resumo_enviado_em timestamptz
);

comment on table public.vigia_estornos_estado is
  'OS-471: uma linha. inicio = quando a vigia nova começou; resumo_enviado_em = quando o resumo da 1ª passada saiu (decisão do Gabriel de 01/12, "Um resumo só").';

insert into public.vigia_estornos_estado (id) values (1) on conflict (id) do nothing;

-- Só a edge (service_role) lê e escreve. Ninguém do navegador.
alter table public.vigia_estornos_conferencias enable row level security;
alter table public.vigia_estornos_estado enable row level security;
revoke all on table public.vigia_estornos_conferencias from public, anon, authenticated;
revoke all on table public.vigia_estornos_estado from public, anon, authenticated;
grant select, insert, update on table public.vigia_estornos_conferencias to service_role;
grant select, update on table public.vigia_estornos_estado to service_role;

-- ----------------------------------------------------------------------------
-- Quem a vigia confere. Um lugar só para a régua, para o lote e o fechamento
-- da 1ª passada nunca contarem coisas diferentes.
-- ----------------------------------------------------------------------------
create or replace function public.vigia_estornos_elegiveis(_dias_pix integer, _dias_cartao integer)
returns table (
  id                      uuid,
  status                  text,
  provider_transaction_id text,
  payment_method          text,
  total_amount            numeric,
  customer_name           text,
  event_id                uuid,
  evento                  text,
  created_at              timestamptz,
  conferido_em            timestamptz,
  ultima_tentativa        timestamptz,
  ultimo_status           text,
  achado_anterior         text,
  marcado_antes           boolean,
  da_primeira_passada     boolean
)
language sql
stable
set search_path = public
as $$
  select o.id, o.status, o.provider_transaction_id, o.payment_method, o.total_amount,
         o.customer_name, o.event_id, e.title, o.created_at, c.conferido_em,
         -- greatest ignora nulo: a última vez que a vigia tentou, com ou sem resposta.
         greatest(c.conferido_em, c.falhou_em), c.ultimo_status, c.achado,
         (c.marcado_em is not null),
         -- Pedido velho (criado antes do início) que ainda não teve resposta de
         -- verdade da Safe2Pay, enquanto o resumo da 1ª passada não saiu.
         (c.conferido_em is null
          and s.inicio is not null
          and o.created_at < s.inicio
          and s.resumo_enviado_em is null) as da_primeira_passada
    from public.orders o
    join public.events e on e.id = o.event_id
    left join public.vigia_estornos_estado s on s.id = 1
    left join public.vigia_estornos_conferencias c on c.order_id = o.id
   where e.payment_provider = 'marcel'
     and o.status = 'paid'
     and o.sale_origin = 'online'
     and o.total_amount > 0
     and o.provider_transaction_id is not null
     and o.review_status is null
     -- Pix e cartão têm prazos diferentes para o dinheiro voltar: no Pix só a
     -- casa devolve, ou o banco pelo MED (80 dias); no cartão, a contestação.
     and o.created_at >= now() - make_interval(days => case when o.payment_method = 'pix'
                                                            then greatest(_dias_pix, 1)
                                                            else greatest(_dias_cartao, 1) end)
$$;

comment on function public.vigia_estornos_elegiveis(integer, integer) is
  'OS-471: vendas online pagas pela Safe2Pay que a marcel-vigia-estornos confere (sem R$ 0, manual, maquininha, totem, marcadas).';

-- ----------------------------------------------------------------------------
-- O lote da rodada: primeiro quem nunca foi tentado (o mais novo antes, para a
-- venda de agora não esperar), depois quem foi tentado há mais tempo, com ou
-- sem resposta (quem falhou vai para trás e não trava a fila).
-- Os três números da fila vêm em toda linha (iguais), para a edge registrar.
-- ----------------------------------------------------------------------------
create or replace function public.vigia_estornos_da_vez(_dias_pix integer, _dias_cartao integer, _limite integer)
returns table (
  id                      uuid,
  status                  text,
  provider_transaction_id text,
  payment_method          text,
  total_amount            numeric,
  customer_name           text,
  event_id                uuid,
  evento                  text,
  created_at              timestamptz,
  conferido_em            timestamptz,
  ultima_tentativa        timestamptz,
  ultimo_status           text,
  achado_anterior         text,
  marcado_antes           boolean,
  da_primeira_passada     boolean,
  na_janela               integer,
  nunca_conferidos        integer,
  primeira_passada_falta  integer
)
language sql
stable
set search_path = public
as $$
  select el.id, el.status, el.provider_transaction_id, el.payment_method, el.total_amount,
         el.customer_name, el.event_id, el.evento, el.created_at, el.conferido_em,
         el.ultima_tentativa, el.ultimo_status, el.achado_anterior, el.marcado_antes, el.da_primeira_passada,
         (count(*) over ())::integer,
         (count(*) filter (where el.conferido_em is null) over ())::integer,
         (count(*) filter (where el.da_primeira_passada) over ())::integer
    from public.vigia_estornos_elegiveis(_dias_pix, _dias_cartao) el
   order by el.ultima_tentativa asc nulls first, el.created_at desc, el.id
   limit greatest(coalesce(_limite, 0), 0)
$$;

comment on function public.vigia_estornos_da_vez(integer, integer, integer) is
  'OS-471: lote da rodada da marcel-vigia-estornos (nunca tentados primeiro, mais novo antes; depois o tentado há mais tempo).';

-- ----------------------------------------------------------------------------
-- Grava uma conferência COM resposta. `achado` e `do_resumo` nunca se perdem
-- numa conferência seguinte; `achado_em` guarda a PRIMEIRA vez.
-- ----------------------------------------------------------------------------
create or replace function public.vigia_estornos_registrar(
  _order_id   uuid,
  _status     text,
  _achado     text default null,
  _do_resumo  boolean default false,
  _da_casa    boolean default false,
  _marcou     boolean default false
)
returns void
language sql
volatile
set search_path = public
as $$
  insert into public.vigia_estornos_conferencias as c
         (order_id, primeira_em, conferido_em, vezes, ultimo_status, achado, achado_em, marcado_em, do_resumo, estorno_da_casa)
  values (_order_id, now(), now(), 1, left(_status, 20), _achado,
          case when _achado is not null then now() end,
          case when coalesce(_marcou, false) then now() end,
          coalesce(_do_resumo, false), coalesce(_da_casa, false))
  on conflict (order_id) do update
     set conferido_em    = now(),
         vezes           = c.vezes + 1,
         ultimo_status   = excluded.ultimo_status,
         achado          = coalesce(excluded.achado, c.achado),
         achado_em       = coalesce(c.achado_em, excluded.achado_em),
         marcado_em      = coalesce(excluded.marcado_em, c.marcado_em),
         do_resumo       = c.do_resumo or excluded.do_resumo,
         estorno_da_casa = c.estorno_da_casa or excluded.estorno_da_casa
$$;

comment on function public.vigia_estornos_registrar(uuid, text, text, boolean, boolean, boolean) is
  'OS-471: grava que a marcel-vigia-estornos conferiu o pedido na Safe2Pay com resposta (hora, status, achado, se marcou).';

-- ----------------------------------------------------------------------------
-- Grava uma tentativa SEM resposta: o pedido vai para trás na fila, mas não
-- conta como conferido (nem fecha a 1ª passada).
-- ----------------------------------------------------------------------------
create or replace function public.vigia_estornos_registrar_falha(_order_id uuid, _motivo text)
returns void
language sql
volatile
set search_path = public
as $$
  insert into public.vigia_estornos_conferencias as c
         (order_id, primeira_em, falhou_em, falhas, ultimo_erro)
  values (_order_id, now(), now(), 1, left(_motivo, 120))
  on conflict (order_id) do update
     set falhou_em   = now(),
         falhas      = c.falhas + 1,
         ultimo_erro = excluded.ultimo_erro
$$;

comment on function public.vigia_estornos_registrar_falha(uuid, text) is
  'OS-471: grava uma tentativa da marcel-vigia-estornos sem resposta da Safe2Pay (o pedido vai para trás na fila, segue não conferido).';

-- ----------------------------------------------------------------------------
-- Fecha a 1ª passada UMA vez: quando nenhum pedido velho da janela falta
-- conferir COM resposta, ou quando passou o prazo (um pedido que a Safe2Pay
-- nunca responde não pode segurar o resumo para sempre). Quem ganha a trava
-- recebe a lista e manda o resumo; as outras chamadas recebem `fechou: false`.
-- A lista sai da própria marca do pedido (`review_reason.primeira_passada`),
-- gravada junto com a bandeira: um pedido marcado nunca fica fora do resumo.
-- ----------------------------------------------------------------------------
create or replace function public.vigia_estornos_fechar_primeira_passada(
  _dias_pix    integer,
  _dias_cartao integer,
  _prazo       interval default interval '3 days'
)
returns jsonb
language plpgsql
volatile
set search_path = public
as $$
declare
  _s        record;
  _falta    integer;
  _velhos   integer;
  _achados  jsonb;
  _qtd      integer;
  _valor    numeric;
begin
  select * into _s from public.vigia_estornos_estado where id = 1 for update;
  if not found or _s.resumo_enviado_em is not null then
    return jsonb_build_object('fechou', false);
  end if;

  select count(*) into _falta
    from public.vigia_estornos_elegiveis(_dias_pix, _dias_cartao) el
   where el.da_primeira_passada;

  -- O prazo conta da PRIMEIRA tentativa de verdade, não da migration: se a
  -- edge subir dias depois da migration, a 1ª rodada não pode fechar o resumo
  -- com nada conferido (todo pedido velho viraria aviso um a um).
  if _falta > 0 and (
       not exists (select 1 from public.vigia_estornos_conferencias)
       or now() < (select min(primeira_em) from public.vigia_estornos_conferencias)
                  + coalesce(_prazo, interval '3 days')) then
    return jsonb_build_object('fechou', false, 'falta', _falta);
  end if;

  update public.vigia_estornos_estado set resumo_enviado_em = now() where id = 1;

  -- Quantas vendas velhas a 1ª passada conferiu COM resposta da Safe2Pay.
  select count(*) into _velhos
    from public.vigia_estornos_conferencias c
    join public.orders o on o.id = c.order_id
   where c.conferido_em is not null
     and o.created_at < _s.inicio;

  select coalesce(jsonb_agg(jsonb_build_object(
           'order_id', o.id, 'achado', o.review_reason->>'achado',
           'status', o.review_reason->>'provider_status',
           'valor', o.total_amount, 'metodo', o.payment_method,
           'evento', e.title, 'cliente', o.customer_name)
           order by o.total_amount desc, o.id), '[]'::jsonb),
         count(*), coalesce(sum(o.total_amount), 0)
    into _achados, _qtd, _valor
    from public.orders o
    left join public.events e on e.id = o.event_id
   where o.review_reason->>'primeira_passada' = 'true';

  return jsonb_build_object(
    'fechou', true,
    'falta', _falta,
    'conferidos', _velhos,
    'quantos', _qtd,
    'valor', _valor,
    'achados', _achados
  );
end;
$$;

comment on function public.vigia_estornos_fechar_primeira_passada(integer, integer, interval) is
  'OS-471: fecha a 1ª passada da marcel-vigia-estornos uma vez só e devolve a lista para o resumo único (decisão do Gabriel de 01/12).';

revoke all on function public.vigia_estornos_elegiveis(integer, integer) from public, anon, authenticated;
revoke all on function public.vigia_estornos_da_vez(integer, integer, integer) from public, anon, authenticated;
revoke all on function public.vigia_estornos_registrar(uuid, text, text, boolean, boolean, boolean) from public, anon, authenticated;
revoke all on function public.vigia_estornos_registrar_falha(uuid, text) from public, anon, authenticated;
revoke all on function public.vigia_estornos_fechar_primeira_passada(integer, integer, interval) from public, anon, authenticated;
grant execute on function public.vigia_estornos_elegiveis(integer, integer) to service_role;
grant execute on function public.vigia_estornos_da_vez(integer, integer, integer) to service_role;
grant execute on function public.vigia_estornos_registrar(uuid, text, text, boolean, boolean, boolean) to service_role;
grant execute on function public.vigia_estornos_registrar_falha(uuid, text) to service_role;
grant execute on function public.vigia_estornos_fechar_primeira_passada(integer, integer, interval) to service_role;
