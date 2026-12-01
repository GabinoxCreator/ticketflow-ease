-- ============================================================================
-- OS-418 · Rende Mais e aporte dentro do sistema (30/11/2026)
--
-- POR QUÊ
--   O Rende Mais (parte da taxa da ticketeira volta ao produtor) e o aporte
--   (adiantamento que se desconta dos repasses) já estão em contrato, mas o
--   sistema não sabia de nenhum dos dois: o repasse saía sem o Rende Mais e
--   sem descontar o aporte, e tudo teria de ser feito à mão em cada fechamento.
--
-- DECISÕES DO GABRIEL (ficha OS-418)
--   16/11 · percentual do Rende Mais livre por contrato (3/2/1 só sugestão);
--           entra sozinho no repasse de cada evento, em linha própria; base =
--           a mesma do repasse (valor do ingresso para o produtor nos pedidos
--           pagos pelo nosso caixa); desligado por padrão, só a casa liga por
--           produtora ("a adesão é travada, e só fica disponível para quem eu
--           libero"); ligado, o produtor vê.
--   16/11 · aporte desconta sozinho dos repasses até zerar; "é 4% ao mês",
--           juros simples por dia (taxa ÷ 30 por dia sobre o saldo devedor,
--           da data do aporte até cada desconto); desconta todo o repasse, do
--           evento marcado no aporte ou de qualquer evento da produtora; a
--           trava de saque da OS-417 liga e desliga sozinha enquanto houver
--           saldo devedor. O Fábio segue a decisão de 15/11 (a casa lança o
--           aporte dele como repasse de R$ 5.200): nada aqui refaz aquilo.
--   24/11 · entram no Rende Mais todos os pedidos pagos dos eventos dela,
--           inclusive os vendidos antes de liberar; repasse já pago não é
--           recalculado.
--   01/12 · "Só por evento nesta versão": a casa libera o Rende Mais evento a
--           evento; liberar por período fica desligado (função recusa com
--           `so_por_evento_nesta_versao` e a tabela não aceita linha sem evento).
--   30/11 · "nao é no repasse que passamos o 2% e sim no fim do evento, entao
--           esse valor fica segurado com nos até o fim": o Rende Mais só entra no
--           repasse depois do fim do evento (o dia seguinte à última data dele, em
--           Brasília, o mesmo corte da gestão para "evento já aconteceu"). Até lá
--           ele aparece ao produtor como segurado. O aporte: "Na hora do repasse".
--
-- COMO O APORTE SE DESCONTA (confirmado pelo Gabriel em 30/11: "Na hora do repasse")
--   O desconto acontece quando a casa gera o repasse (`casa_pedir_repasse`):
--   antes de abrir o pedido, o sistema tira do disponível do evento o saldo
--   devedor dos aportes que podem ser pagos por ele, com os juros até aquele
--   dia, e grava cada desconto em `aporte_descontos` (livro só de acréscimo).
--   Enquanto houver saldo devedor, `pendencias_de_repasse` devolve
--   `saque_travado` (a mesma trava da OS-417, com a mesma frase): o produtor
--   não pede saque e quem gera o repasse é a casa. Zerado, a trava some
--   sozinha. A trava manual da OS-417 (`travas_de_saque`) não é tocada.
--
-- O QUE MUDA
--   1. Tabelas novas, fechadas (RLS sem regra, só service_role):
--      `rende_mais_adesoes`, `aportes`, `aporte_descontos`,
--      `rende_mais_nos_repasses` (o Rende Mais que entrou em cada pedido de
--      repasse, gravado na hora: o piso) e `rende_mais_fim_do_evento` (a maior
--      data de fim que cada evento já teve e a primeira data dele, que é a que
--      a adesão por período confere). Nada se apaga: aporte se cancela
--      (só sem desconto), adesão se desliga, desconto e piso não mudam nem saem.
--      GATILHOS NOVOS EM TABELAS QUE JÁ EXISTEM: `trg_os418_rende_mais_no_repasse`
--      (after insert em `payouts`) e `trg_os418_fim_do_evento` (after insert ou
--      update de date/end_date em `events`).
--   2. Leitura: `rende_mais_percentual`, `_evento_acabou`,
--      `rende_mais_acumulado` (o que o evento juntou), `_rende_mais_pela_regra`,
--      `_fim_do_evento`, `rende_mais_do_evento` (o que entra no repasse: só
--      depois do fim do evento; o percentual de hoje vale para o evento todo, e
--      o que já foi pago nunca vira dívida),
--      `rende_mais_segurado` (o que espera o fim do evento),
--      `aporte_descontado_do_evento`, `aporte_situacao`,
--      `aporte_saldo_da_produtora` (só service_role) e
--      `meu_rende_mais_e_aporte` (o painel do produtor, só o dele).
--   3. Casa (só service_role, com auditoria em `audit_logs`):
--      `casa_liberar_rende_mais`, `casa_desligar_rende_mais`,
--      `casa_registrar_aporte`, `casa_cancelar_aporte` e
--      `casa_corrigir_fim_do_evento` (o fim do evento só anda para a frente
--      sozinho; para trás, só a casa, com motivo).
--   4. O repasse: `base_de_repasse` soma o Rende Mais (só depois do fim do
--      evento) e tira o aporte já descontado; `resumo_repasse_do_evento` ganha
--      quatro colunas no fim (rende_mais, rende_mais_percentual,
--      aporte_descontado, rende_mais_segurado);
--      `gestao_repasse_extrato` faz a mesma conta na hora do pedido (o Rende
--      Mais só conta no retrato se, naquela hora, a adesão já estava ligada e o
--      evento já tinha acabado: repasse já pago não muda) e ganha seis campos no
--      `extrato`;
--      `gestao_repasse_pedidos` ganha as linhas do Rende Mais e de cada
--      desconto do aporte; `pendencias_de_repasse` liga `saque_travado` com
--      saldo devedor; `casa_pedir_repasse` desconta o aporte primeiro e aceita
--      valor nulo (tudo o que sobrar) ou zero (só descontar o aporte).
--
-- O QUE NÃO MUDA
--   Produtora sem adesão e sem aporte (todas, logo depois de aplicar): os
--   mesmos números em todas as funções acima, os mesmos pedidos de repasse e
--   as mesmas pendências. `request_payout`, `travas_de_saque`, as edges e os
--   pagamentos já feitos.
--
-- DEPOIS DE APLICAR (passo do maestro, 🔜 na Doca)
--   O Rende Mais do Fábio (decisão do Gabriel de 16/11, item 8): 2% no Curral.
--   select public.casa_liberar_rende_mais('dd84e0f6-f133-454a-8170-6c1663312c98',
--     2, 'Contrato de 12/11/2026, cláusula 5: taxa de 12% = 10% FestPag + 2% produtor',
--     'maestro', '9241502d-2c4d-4168-90cb-df150da97ecb');
--
-- COMO VOLTAR ATRÁS
--   Sem desfazer nada: desligar a adesão (`casa_desligar_rende_mais`); o
--   percentual de hoje vale para o evento todo, e o que já foi pago nunca vira
--   dívida (o piso do livro `rende_mais_nos_repasses`). Cancelar aporte sem
--   desconto (`casa_cancelar_aporte`).
--   Desfazer a migration:
--   1. Recriar `base_de_repasse`, `gestao_repasse_extrato` e
--      `gestao_repasse_pedidos` como na 20261116090000 (OS-416), e
--      `pendencias_de_repasse` e `casa_pedir_repasse` como na 20261113150000
--      (OS-417), com `create or replace` (guardam permissões e comentários;
--      os comentários de `base_de_repasse` e `pendencias_de_repasse` voltam
--      como estão nas migrations de origem).
--   2. `resumo_repasse_do_evento`: `drop function` e `create function` com SÓ
--      o corpo da 20260923150000 (linhas 317 a 344; NÃO o grant dela, que dá
--      execute a authenticated), depois o revoke da OS-448 e o comentário que o
--      drop apaga:
--        revoke all on function public.resumo_repasse_do_evento(uuid) from public, anon, authenticated;
--        grant execute on function public.resumo_repasse_do_evento(uuid) to service_role;
--        comment on function public.resumo_repasse_do_evento(uuid) is
--          'Retrato do repasse de um evento para o aviso: base custodiada, quantos pedidos, ja pago, ja pedido e o que sobra.';
--   3. Nesta ordem: os dois gatilhos novos em tabelas que ficam
--      (`drop trigger trg_os418_rende_mais_no_repasse on public.payouts;
--      drop trigger trg_os418_fim_do_evento on public.events;`), depois as cinco
--      tabelas novas (levam junto os gatilhos delas, que usam
--      `_os418_guarda_livro`), depois as funções novas. Só se nenhum aporte
--      tiver desconto gravado: os descontos já saíram do repasse e precisam ir
--      para a nota de quem voltar atrás.
-- ============================================================================


-- ── 1. As tabelas ───────────────────────────────────────────────────────────

-- Adesão ao Rende Mais: uma linha por liberação da casa, sempre de UM evento
-- (event_id; decisão do Gabriel de 01/12, "Só por evento nesta versão"). As colunas
-- de período (vale_de e vale_ate) ficam para quando a liberação por período voltar.
-- Desligar = desligada_em.
create table if not exists public.rende_mais_adesoes (
  id                  uuid primary key default gen_random_uuid(),
  producer_profile_id uuid not null references public.producer_profiles(id) on delete restrict,
  percentual          numeric(5,2) not null check (percentual > 0 and percentual <= 20),
  event_id            uuid references public.events(id) on delete restrict,
  vale_de             date,
  vale_ate            date,
  motivo              text not null,
  liberada_por        text not null,
  liberada_em         timestamptz not null default now(),
  desligada_em        timestamptz,
  desligada_por       text,
  desligada_motivo    text,
  constraint rende_mais_periodo_ordem check (vale_de is null or vale_ate is null or vale_ate >= vale_de),
  constraint rende_mais_evento_ou_periodo check (event_id is null or (vale_de is null and vale_ate is null)),
  -- Decisão do Gabriel de 01/12: "Só por evento nesta versão". A liberação por
  -- período fica desligada (o produtor mexe na data do evento e a casa ainda não
  -- tem como corrigir a primeira data nem tirar um evento do período). As colunas
  -- de período ficam para quando religar.
  constraint rende_mais_so_por_evento check (event_id is not null)
);
create index if not exists rende_mais_adesoes_produtora_idx on public.rende_mais_adesoes (producer_profile_id);

-- Aporte: o adiantamento. taxa_mensal em % ao mês (juros simples, ÷ 30 por dia).
-- event_id nulo = desconta de qualquer evento da produtora.
create table if not exists public.aportes (
  id                  uuid primary key default gen_random_uuid(),
  producer_profile_id uuid not null references public.producer_profiles(id) on delete restrict,
  event_id            uuid references public.events(id) on delete restrict,
  valor               numeric(12,2) not null check (valor > 0),
  taxa_mensal         numeric(6,3) not null check (taxa_mensal >= 0 and taxa_mensal <= 20),
  concedido_em        date not null,
  nota                text,
  registrado_por      text not null,
  registrado_em       timestamptz not null default now(),
  cancelado_em        timestamptz,
  cancelado_por       text,
  cancelado_motivo    text
);
create index if not exists aportes_produtora_idx on public.aportes (producer_profile_id);

-- Cada desconto do aporte num repasse. Livro só de acréscimo.
--   juros_do_periodo: juros que correram desde o desconto anterior (ou do aporte);
--   juros e principal: como o valor descontado se divide (juros primeiro).
create table if not exists public.aporte_descontos (
  id                uuid primary key default gen_random_uuid(),
  aporte_id         uuid not null references public.aportes(id) on delete restrict,
  event_id          uuid not null references public.events(id) on delete restrict,
  dia               date not null,
  dias              integer not null check (dias >= 0),
  juros_do_periodo  numeric(12,2) not null check (juros_do_periodo >= 0),
  juros             numeric(12,2) not null check (juros >= 0),
  principal         numeric(12,2) not null check (principal >= 0),
  valor             numeric(12,2) not null check (valor > 0),
  payout_id         uuid references public.payouts(id) on delete restrict,
  motivo            text not null,
  em                timestamptz not null default now(),
  constraint aporte_desconto_soma check (valor = juros + principal)
);
create index if not exists aporte_descontos_evento_idx on public.aporte_descontos (event_id);
create index if not exists aporte_descontos_aporte_idx on public.aporte_descontos (aporte_id);

alter table public.rende_mais_adesoes enable row level security;
alter table public.aportes            enable row level security;
alter table public.aporte_descontos   enable row level security;
revoke all on table public.rende_mais_adesoes from public, anon, authenticated;
revoke all on table public.aportes            from public, anon, authenticated;
revoke all on table public.aporte_descontos   from public, anon, authenticated;
grant all on table public.rende_mais_adesoes to service_role;
grant all on table public.aportes            to service_role;
grant all on table public.aporte_descontos   to service_role;

-- O Rende Mais que entrou em cada pedido de repasse, gravado NA HORA do pedido
-- (gatilho no insert de `payouts`). É o piso: o que já entrou num repasse pedido
-- ou pago nunca sai da base, mesmo que depois a data do evento, a produtora do
-- evento ou a adesão mudem (revisão 2). Livro só de acréscimo; sem linha = 0.
create table if not exists public.rende_mais_nos_repasses (
  payout_id  uuid primary key references public.payouts(id) on delete restrict,
  event_id   uuid not null references public.events(id) on delete restrict,
  valor      numeric(12,2) not null check (valor > 0),
  em         timestamptz not null default now()
);
create index if not exists rende_mais_nos_repasses_evento_idx on public.rende_mais_nos_repasses (event_id);

-- A maior data de fim que o evento já teve e a PRIMEIRA data dele (gatilho em
-- `events`). O produtor edita a data do evento:
--   * o fim, para o Rende Mais, é a mais tarde entre a data de hoje e `maior_fim`:
--     pôr a data no passado não solta o Rende Mais antes do fim de verdade
--     (revisão 2). Adiar empurra o fim para a frente. Data corrigida para trás:
--     o Rende Mais espera a maior data, e a casa corrige pela função
--     `casa_corrigir_fim_do_evento`, com motivo e auditoria (decisão do Gabriel de
--     30/11: "Esperar a maior data, a casa corrige");
--   * a adesão por PERÍODO (desligada nesta versão, decisão de 01/12) confere a
--     `primeira_data`, que o produtor não muda:
--     levar um evento antigo para dentro do período não dá Rende Mais (revisão 3).
create table if not exists public.rende_mais_fim_do_evento (
  event_id       uuid primary key references public.events(id) on delete cascade,
  maior_fim      date not null,
  primeira_data  date,
  atualizado_em  timestamptz not null default now()
);

alter table public.rende_mais_nos_repasses  enable row level security;
alter table public.rende_mais_fim_do_evento enable row level security;
revoke all on table public.rende_mais_nos_repasses  from public, anon, authenticated;
revoke all on table public.rende_mais_fim_do_evento from public, anon, authenticated;
grant all on table public.rende_mais_nos_repasses  to service_role;
grant all on table public.rende_mais_fim_do_evento to service_role;

insert into public.rende_mais_fim_do_evento (event_id, maior_fim, primeira_data)
select e.id, coalesce(e.end_date, e.date), e.date
  from public.events e
 where coalesce(e.end_date, e.date) is not null
on conflict (event_id) do nothing;

-- Nada se apaga e o dinheiro não se reescreve (vale até para a chave de serviço).
create or replace function public._os418_guarda_livro()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'os418_nao_se_apaga: % (cancele ou desligue pela função da casa)', tg_table_name
      using errcode = '42501';
  end if;

  if tg_table_name in ('aporte_descontos', 'rende_mais_nos_repasses') then
    raise exception 'os418_livro_nao_muda: %', tg_table_name using errcode = '42501';
  elsif tg_table_name = 'aportes' then
    if (new.producer_profile_id, new.event_id, new.valor, new.taxa_mensal, new.concedido_em,
        new.registrado_por, new.registrado_em)
       is distinct from
       (old.producer_profile_id, old.event_id, old.valor, old.taxa_mensal, old.concedido_em,
        old.registrado_por, old.registrado_em)
       or old.cancelado_em is not null then
      raise exception 'os418_aporte_nao_muda (só cancelar, uma vez)' using errcode = '42501';
    end if;
  elsif tg_table_name = 'rende_mais_adesoes' then
    if (new.producer_profile_id, new.percentual, new.event_id, new.vale_de, new.vale_ate,
        new.motivo, new.liberada_por, new.liberada_em)
       is distinct from
       (old.producer_profile_id, old.percentual, old.event_id, old.vale_de, old.vale_ate,
        old.motivo, old.liberada_por, old.liberada_em)
       or old.desligada_em is not null then
      raise exception 'os418_adesao_nao_muda (só desligar, uma vez)' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public._os418_guarda_livro() from public, anon, authenticated;

drop trigger if exists trg_os418_guarda_descontos on public.aporte_descontos;
create trigger trg_os418_guarda_descontos before update or delete on public.aporte_descontos
  for each row execute function public._os418_guarda_livro();
drop trigger if exists trg_os418_guarda_aportes on public.aportes;
create trigger trg_os418_guarda_aportes before update or delete on public.aportes
  for each row execute function public._os418_guarda_livro();
drop trigger if exists trg_os418_guarda_rende_nos_repasses on public.rende_mais_nos_repasses;
create trigger trg_os418_guarda_rende_nos_repasses before update or delete on public.rende_mais_nos_repasses
  for each row execute function public._os418_guarda_livro();
drop trigger if exists trg_os418_guarda_adesoes on public.rende_mais_adesoes;
create trigger trg_os418_guarda_adesoes before update or delete on public.rende_mais_adesoes
  for each row execute function public._os418_guarda_livro();


-- ── 2. Leitura do Rende Mais ────────────────────────────────────────────────

-- O percentual que vale para o evento num instante (nulo = agora). 0 = sem
-- Rende Mais. Adesão do evento vence a do período; entre iguais, a mais nova
-- (empate no mesmo instante: a de maior id, só para a resposta ser sempre a mesma).
create or replace function public.rende_mais_percentual(_event_id uuid, _em timestamptz default null)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  select coalesce((
    select a.percentual
      from public.events e
      left join public.rende_mais_fim_do_evento f on f.event_id = e.id
      join public.rende_mais_adesoes a on a.producer_profile_id = e.producer_profile_id
     where e.id = _event_id
       and a.liberada_em <= coalesce(_em, now())
       and (a.desligada_em is null or a.desligada_em > coalesce(_em, now()))
       and (a.event_id = e.id
            or (a.event_id is null
                and (a.vale_de  is null or coalesce(f.primeira_data, e.date) >= a.vale_de)
                and (a.vale_ate is null or coalesce(f.primeira_data, e.date) <= a.vale_ate)))
     order by (a.event_id is not null) desc, a.liberada_em desc, a.id desc
     limit 1), 0);
$$;

-- A conta do Rende Mais sobre uma base (uma fórmula só, usada em todo lugar).
create or replace function public._rende_mais_sobre(_base numeric, _percentual numeric)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case when coalesce(_percentual, 0) <= 0 then 0::numeric
              else round(greatest(0, coalesce(_base, 0)) * _percentual / 100.0, 2) end;
$$;

-- O fim do evento para o Rende Mais: a última data do evento (end_date, ou date),
-- ou a maior que ele já teve, a que for mais tarde (revisão 2: a data o produtor
-- edita; pôr no passado não antecipa nada). Sem data = nulo.
create or replace function public._fim_do_evento(_event_id uuid)
returns date
language sql
stable security definer
set search_path = public
as $$
  select greatest(coalesce(e.end_date, e.date), f.maior_fim)
    from public.events e
    left join public.rende_mais_fim_do_evento f on f.event_id = e.id
   where e.id = _event_id;
$$;

-- O evento acabou? (decisão do Gabriel de 30/11: o Rende Mais "fica segurado com
-- nós até o fim" do evento). Acabou = já passou o fim do evento (`_fim_do_evento`),
-- no horário de Brasília: o dia seguinte. É o corte que a gestão usa para "evento
-- já aconteceu" (gestao_repasse_extrato). Sem data = não acabou.
create or replace function public._evento_acabou(_event_id uuid, _em timestamptz default null)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select coalesce(public._fim_do_evento(_event_id) < (coalesce(_em, now()) at time zone 'America/Sao_Paulo')::date, false);
$$;

-- Guarda a maior data de fim já vista (insert e update de date/end_date).
create or replace function public._os418_guarda_fim_do_evento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.end_date, new.date) is not null then
    insert into public.rende_mais_fim_do_evento as f (event_id, maior_fim, primeira_data)
    values (new.id, coalesce(new.end_date, new.date), new.date)
    on conflict (event_id) do update
      set maior_fim = excluded.maior_fim, atualizado_em = now()
      where excluded.maior_fim > f.maior_fim;
  end if;
  return null;
end;
$$;
revoke all on function public._os418_guarda_fim_do_evento() from public, anon, authenticated;
drop trigger if exists trg_os418_fim_do_evento on public.events;
create trigger trg_os418_fim_do_evento after insert or update of date, end_date on public.events
  for each row execute function public._os418_guarda_fim_do_evento();

-- O Rende Mais que o evento já juntou (segurado ou não): o percentual sobre a
-- mesma base do repasse (pedidos pagos pelo nosso caixa, valor do ingresso para o
-- produtor). Com _ate: só os pedidos até ali e o percentual que valia ali.
create or replace function public.rende_mais_acumulado(_event_id uuid, _ate timestamptz default null)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  -- Sem percentual, nem soma os pedidos (a base de todo evento passa por aqui).
  select case when public.rende_mais_percentual(_event_id, _ate) <= 0 then 0::numeric
         else public._rende_mais_sobre(
           (select coalesce(sum(public.order_producer_value(o)), 0)
              from public.orders o
             where o.event_id = _event_id
               and o.status in ('paid', 'completed')
               and coalesce(o.sale_origin, 'online') not in ('courtesy', 'manual')
               and lower(coalesce(o.payment_method, '')) not in ('cash', 'dinheiro')
               and lower(coalesce(o.manual_payment_method, '')) <> 'dinheiro'
               and (_ate is null or o.created_at <= _ate)),
           public.rende_mais_percentual(_event_id, _ate)) end;
$$;

-- A regra pura num instante: depois do fim do evento, o que a adesão ligada
-- naquele instante dá sobre os pedidos até ali; antes do fim, 0 (segurado).
create or replace function public._rende_mais_pela_regra(_event_id uuid, _ate timestamptz default null)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  select case when public._evento_acabou(_event_id, _ate)
              then public.rende_mais_acumulado(_event_id, _ate)
              else 0::numeric end;
$$;

-- O Rende Mais que entra no repasse: só depois do fim do evento (até lá fica
-- segurado com a FestPag). Com _ate: o que já entrava naquele instante (o retrato
-- do pedido de repasse; pedido feito antes do fim do evento não leva o Rende Mais).
-- Nunca menos do que já entrou num repasse pedido ou pago (decisão de 24/11:
-- "repasse já pago não é recalculado"): o piso é o maior valor gravado no livro
-- `rende_mais_nos_repasses` na hora de cada pedido ainda pedido ou pago (repasse
-- cancelado sai do piso). O percentual de hoje vale para o evento todo; o que já
-- foi pago nunca vira dívida.
create or replace function public.rende_mais_do_evento(_event_id uuid, _ate timestamptz default null)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  select greatest(
           public._rende_mais_pela_regra(_event_id, _ate),
           coalesce((
             select max(l.valor)
               from public.rende_mais_nos_repasses l
               join public.payouts p on p.id = l.payout_id
              where p.event_id = _event_id
                and p.status in ('paid', 'requested')
                and (_ate is null or least(p.created_at, coalesce(p.paid_at, p.created_at)) <= _ate)), 0));
$$;

-- Grava, na hora do pedido de repasse, o Rende Mais que entrou nele (o piso).
create or replace function public._os418_rende_mais_no_repasse()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  _v numeric;
begin
  if new.event_id is not null then
    _v := public.rende_mais_do_evento(new.event_id);
    if _v > 0 then
      insert into public.rende_mais_nos_repasses (payout_id, event_id, valor)
      values (new.id, new.event_id, round(_v, 2));
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public._os418_rende_mais_no_repasse() from public, anon, authenticated;
drop trigger if exists trg_os418_rende_mais_no_repasse on public.payouts;
create trigger trg_os418_rende_mais_no_repasse after insert on public.payouts
  for each row execute function public._os418_rende_mais_no_repasse();

-- O Rende Mais segurado: o que o evento juntou e ainda não entrou no repasse
-- porque o evento não acabou (descontado o que já entrou num repasse, para o
-- evento adiado depois de um repasse não mostrar duas vezes). Evento acabado: 0.
create or replace function public.rende_mais_segurado(_event_id uuid, _ate timestamptz default null)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  select case when public._evento_acabou(_event_id, _ate) then 0::numeric
              else greatest(0, public.rende_mais_acumulado(_event_id, _ate)
                               - public.rende_mais_do_evento(_event_id, _ate)) end;
$$;


-- ── 3. Leitura do aporte ────────────────────────────────────────────────────

-- O que já foi descontado de aporte no repasse do evento (até _ate, se vier).
create or replace function public.aporte_descontado_do_evento(_event_id uuid, _ate timestamptz default null)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  select coalesce(sum(d.valor), 0)
    from public.aporte_descontos d
   where d.event_id = _event_id
     and (_ate is null or d.em <= _ate);
$$;

-- A situação de um aporte num dia (nulo = hoje, em Brasília). Juros simples:
-- taxa_mensal ÷ 30 por dia, só sobre o principal que falta, desde o último
-- desconto (ou desde o aporte). O que foi descontado paga juros primeiro.
-- Aporte cancelado = tudo zero.
create or replace function public.aporte_situacao(_aporte_id uuid, _dia date default null)
returns table (principal numeric, juros_pendentes numeric, juros_correndo numeric,
               saldo numeric, ultimo_dia date, dias integer)
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _a    public.aportes%rowtype;
  _hoje date := coalesce(_dia, (now() at time zone 'America/Sao_Paulo')::date);
  _p    numeric;
  _jp   numeric;
  _ult  date;
  _d    integer;
  _jc   numeric;
begin
  select * into _a from public.aportes a where a.id = _aporte_id;
  if not found or _a.cancelado_em is not null then
    return query select 0::numeric, 0::numeric, 0::numeric, 0::numeric, null::date, 0;
    return;
  end if;

  select _a.valor - coalesce(sum(d.principal), 0),
         coalesce(sum(d.juros_do_periodo), 0) - coalesce(sum(d.juros), 0),
         max(d.dia)
    into _p, _jp, _ult
    from public.aporte_descontos d
   where d.aporte_id = _aporte_id;

  _ult := greatest(_a.concedido_em, coalesce(_ult, _a.concedido_em));
  _d   := greatest(0, _hoje - _ult);
  _jc  := case when _p > 0 then round(_p * _a.taxa_mensal / 100.0 / 30.0 * _d, 2) else 0 end;

  return query select _p, _jp, _jc, _p + _jp + _jc, _ult, _d;
end;
$$;

-- O saldo devedor de todos os aportes da produtora, hoje (ou no dia pedido).
create or replace function public.aporte_saldo_da_produtora(_producer_profile_id uuid, _dia date default null)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  select coalesce(sum(s.saldo), 0)
    from public.aportes a
    cross join lateral public.aporte_situacao(a.id, _dia) s
   where a.producer_profile_id = _producer_profile_id
     and a.cancelado_em is null;
$$;


-- ── 4. O repasse ────────────────────────────────────────────────────────────

-- O que passou pelo nosso caixa (como antes), menos a taxa que o comprador pagou
-- em dinheiro e ficou com o produtor (OS-416), mais o Rende Mais do evento DEPOIS
-- do fim do evento (até lá fica segurado) e menos o aporte já descontado nele
-- (OS-418). Sem adesão e sem aporte: igual a antes. Pode dar negativo: é a dívida
-- do produtor com a casa.
create or replace function public.base_de_repasse(_event_id uuid)
returns numeric
language sql
stable security definer
set search_path = public
as $$
  select s.v
         - public.taxa_do_dinheiro(_event_id)
         + public.rende_mais_do_evento(_event_id)
         - public.aporte_descontado_do_evento(_event_id)
    from (
      select greatest(0, coalesce(sum(public.order_producer_value(o)), 0)) as v
        from public.orders o
       where o.event_id = _event_id
         and o.status in ('paid', 'completed')
         and coalesce(o.sale_origin, 'online') not in ('courtesy', 'manual')
         and lower(coalesce(o.payment_method, '')) not in ('cash', 'dinheiro')
         and lower(coalesce(o.manual_payment_method, '')) <> 'dinheiro'
    ) s;
$$;

-- Colunas novas no fim: drop + create (o tipo de volta mudou). As edges
-- `aviso-repasse` e `aviso-reembolso` leem pelo nome e não mudam.
drop function if exists public.resumo_repasse_do_evento(uuid);
create function public.resumo_repasse_do_evento(_event_id uuid)
returns table (base numeric, pedidos_pagos integer, ja_pago numeric, ja_pedido numeric, disponivel numeric,
               rende_mais numeric, rende_mais_percentual numeric, aporte_descontado numeric,
               rende_mais_segurado numeric)
language sql
stable security definer
set search_path = public
as $$
  select
    public.base_de_repasse(_event_id),
    (select count(*)::integer
       from public.orders o
      where o.event_id = _event_id
        and o.status in ('paid', 'completed')
        and coalesce(o.sale_origin, 'online') not in ('courtesy', 'manual')
        and lower(coalesce(o.payment_method, '')) not in ('cash', 'dinheiro')
        and lower(coalesce(o.manual_payment_method, '')) <> 'dinheiro'),
    (select coalesce(sum(net_amount), 0) from public.payouts where event_id = _event_id and status = 'paid'),
    (select coalesce(sum(net_amount), 0) from public.payouts where event_id = _event_id and status = 'requested'),
    greatest(0, public.base_de_repasse(_event_id)
                - (select coalesce(sum(net_amount), 0) from public.payouts where event_id = _event_id and status = 'paid')
                - (select coalesce(sum(net_amount), 0) from public.payouts where event_id = _event_id and status = 'requested')),
    public.rende_mais_do_evento(_event_id),
    public.rende_mais_percentual(_event_id),
    public.aporte_descontado_do_evento(_event_id),
    public.rende_mais_segurado(_event_id);
$$;
-- Igual à OS-448: o drop devolve o execute a anon e authenticated; fechar de novo.
-- O drop apaga o comentário: escrito de novo, com as colunas novas.
comment on function public.resumo_repasse_do_evento(uuid) is
  'Retrato do repasse de um evento para o aviso: base custodiada, quantos pedidos, ja pago, ja pedido e o que sobra; OS-418: Rende Mais no repasse e o percentual, aporte descontado e Rende Mais segurado ate o fim do evento.';
revoke all on function public.resumo_repasse_do_evento(uuid) from public, anon, authenticated;
grant execute on function public.resumo_repasse_do_evento(uuid) to service_role;

-- O extrato do pedido de repasse para a gestão: a mesma conta da base, na hora do
-- pedido. O Rende Mais entra no retrato só se a adesão já estava ligada naquela
-- hora (rende_mais_do_evento com _ate): repasse pago antes de liberar não muda.
create or replace function public.gestao_repasse_extrato(p_payout_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _p               public.payouts%rowtype;
  _pp              record;
  _e               record;
  _snap            jsonb;
  _ant             jsonb;
  _baixa           record;
  _hoje            date := (now() at time zone 'America/Sao_Paulo')::date;
  _momento         timestamptz;
  _fim_evento      date;
  _base_no_pedido  numeric := 0;
  _pedidos_no_ped  integer := 0;
  _taxa_din_ped    numeric := 0;
  _taxa_din_agora  numeric := 0;
  _rende_ped       numeric := 0;
  _rende_agora     numeric := 0;
  _rende_pct       numeric := 0;
  _aporte_ped      numeric := 0;
  _aporte_agora    numeric := 0;
  _pedidos_din     integer := 0;
  _base_agora      numeric := 0;
  _pagos_antes     numeric := 0;
  _repasses_antes  integer := 0;
  _comprometido    numeric := 0;
  _disponivel      numeric;
  _diferenca       numeric;
  _saldo_depois    numeric;
  _doc_produtora   text;
  _doc_titular     text;
  _pix             text;
  _pix_digitos     text;
  _conta           text;
  _ant_pix         text;
  _ant_doc         text;
  _ant_conta       text;
  _titular_bate    boolean;
  _pix_mudou       boolean;
  _adiantamento    boolean;
  _alertas         text[] := '{}';
begin
  select * into _p from public.payouts where id = p_payout_id;
  if not found then
    return null;
  end if;
  _momento := least(_p.created_at, coalesce(_p.paid_at, _p.created_at));
  select pp.id, pp.brand_name, pp.legal_name, pp.document
    into _pp from public.producer_profiles pp where pp.id = _p.producer_profile_id;
  select ev.id, ev.title, ev.date, ev.time, ev.end_date
    into _e from public.events ev where ev.id = _p.event_id;
  if _p.event_id is not null then
    select coalesce(sum(public.order_producer_value(o)) filter (where o.created_at <= _momento), 0),
           count(*) filter (where o.created_at <= _momento)
      into _base_no_pedido, _pedidos_no_ped
      from public.orders o
     where o.event_id = _p.event_id
       and o.status in ('paid', 'completed')
       and coalesce(o.sale_origin, 'online') not in ('courtesy', 'manual')
       and lower(coalesce(o.payment_method, '')) not in ('cash', 'dinheiro')
       and lower(coalesce(o.manual_payment_method, '')) <> 'dinheiro';
    -- OS-416: a taxa cobrada no dinheiro até a hora do pedido sai da base, como
    -- em `base_de_repasse`. Os pedidos em dinheiro com taxa entram na contagem
    -- porque `gestao_repasse_pedidos` os lista (linha negativa).
    _taxa_din_ped   := public.taxa_do_dinheiro(_p.event_id, _momento);
    _taxa_din_agora := public.taxa_do_dinheiro(_p.event_id);
    -- OS-418: o Rende Mais e o aporte descontado, na hora do pedido e hoje.
    _rende_ped    := public.rende_mais_do_evento(_p.event_id, _momento);
    _rende_agora  := public.rende_mais_do_evento(_p.event_id);
    _rende_pct    := public.rende_mais_percentual(_p.event_id);
    _aporte_ped   := public.aporte_descontado_do_evento(_p.event_id, _momento);
    _aporte_agora := public.aporte_descontado_do_evento(_p.event_id);
    select count(*)
      into _pedidos_din
      from public.orders o
     where o.event_id = _p.event_id
       and o.status in ('paid', 'completed')
       and coalesce(o.sale_origin, 'online') <> 'courtesy'
       and public.taxa_do_dinheiro_do_pedido(o) > 0
       and o.created_at <= _momento;
    _base_no_pedido := greatest(0, _base_no_pedido) - _taxa_din_ped + _rende_ped - _aporte_ped;
    _pedidos_no_ped := _pedidos_no_ped + _pedidos_din;
    _base_agora := public.base_de_repasse(_p.event_id);
    select coalesce(sum(q.net_amount), 0), count(*)
      into _pagos_antes, _repasses_antes
      from public.payouts q
     where q.event_id = _p.event_id
       and q.id <> _p.id
       and q.status = 'paid'
       and coalesce(q.paid_at, q.created_at) < _momento;
    select coalesce(sum(q.net_amount), 0)
      into _comprometido
      from public.payouts q
     where q.event_id = _p.event_id
       and q.status in ('paid', 'requested');
    _disponivel   := _base_no_pedido - _pagos_antes;
    _diferenca    := round(_p.net_amount - _disponivel, 2);
    _saldo_depois := round(_base_agora - _comprometido, 2);
    if abs(_diferenca) > 0.01 then _alertas := array_append(_alertas, 'conta_nao_bate'); end if;
    if _p.status = 'requested' and _saldo_depois < -0.01 then
      _alertas := array_append(_alertas, 'saldo_negativo');
    end if;
  else
    _alertas := array_append(_alertas, 'sem_evento');
  end if;
  _fim_evento := coalesce(_e.end_date, _e.date);
  if _fim_evento is not null then
    _adiantamento := case
      when _p.status = 'paid' then
        (coalesce(_p.paid_at, _p.updated_at) at time zone 'America/Sao_Paulo')::date <= _fim_evento
      else _hoje <= _fim_evento
    end;
    if _adiantamento then _alertas := array_append(_alertas, 'adiantamento'); end if;
  end if;
  _snap          := coalesce(_p.bank_account_snapshot, '{}'::jsonb);
  _doc_produtora := nullif(regexp_replace(coalesce(_pp.document, ''), '\D', '', 'g'), '');
  _doc_titular   := nullif(regexp_replace(coalesce(_snap->>'account_holder_document', ''), '\D', '', 'g'), '');
  _pix           := nullif(lower(btrim(coalesce(_snap->>'pix_key', ''))), '');
  _pix_digitos   := nullif(regexp_replace(coalesce(_pix, ''), '\D', '', 'g'), '');
  _conta         := nullif(regexp_replace(coalesce(_snap->>'agency', '') || coalesce(_snap->>'account_number', ''), '\D', '', 'g'), '');
  _titular_bate := case
    when _doc_produtora is null then null
    when _doc_titular is not null then _doc_titular = _doc_produtora
    when _pix_digitos is not null and _pix_digitos = _doc_produtora then true
    else null
  end;
  if _titular_bate is false then _alertas := array_append(_alertas, 'titular_diferente'); end if;
  select q.bank_account_snapshot
    into _ant
    from public.payouts q
   where q.producer_profile_id = _p.producer_profile_id
     and q.id <> _p.id
     and q.status = 'paid'
     and coalesce(q.paid_at, q.created_at) < _momento
   order by coalesce(q.paid_at, q.created_at) desc
   limit 1;
  if _ant is not null then
    _ant_pix   := nullif(lower(btrim(coalesce(_ant->>'pix_key', ''))), '');
    _ant_doc   := nullif(regexp_replace(coalesce(_ant->>'account_holder_document', ''), '\D', '', 'g'), '');
    _ant_conta := nullif(regexp_replace(coalesce(_ant->>'agency', '') || coalesce(_ant->>'account_number', ''), '\D', '', 'g'), '');
    _pix_mudou := (_pix is not null and _ant_pix is not null and _pix <> _ant_pix)
               or (_doc_titular is not null and _ant_doc is not null and _doc_titular <> _ant_doc)
               or (_pix is null and _ant_pix is null and _conta is not null and _ant_conta is not null and _conta <> _ant_conta);
    if _pix_mudou then _alertas := array_append(_alertas, 'pix_mudou'); end if;
  end if;
  select a.created_at, a.metadata
    into _baixa
    from public.audit_logs a
   where a.target_type = 'payout'
     and a.target_id = _p.id
     and a.action = 'payout_marked_paid'
   order by a.created_at desc
   limit 1;
  return jsonb_build_object(
    'id', _p.id,
    'status', _p.status,
    'valor', _p.net_amount,
    'pedido_em', _p.created_at,
    'momento_da_conta', _momento,
    'pago_em', _p.paid_at,
    'comprovante_path', _p.receipt_url,
    'produtor', jsonb_build_object(
      'id', _pp.id, 'nome', coalesce(nullif(btrim(_pp.brand_name), ''), _pp.legal_name),
      'razao_social', _pp.legal_name, 'documento', _pp.document),
    'evento', case when _e.id is null then null else jsonb_build_object(
      'id', _e.id, 'titulo', _e.title, 'data', _e.date, 'hora', _e.time, 'fim', _fim_evento) end,
    'evento_ja_aconteceu', case when _fim_evento is null then null else _fim_evento < _hoje end,
    'adiantamento', _adiantamento,
    'extrato', case when _p.event_id is null then null else jsonb_build_object(
      'base_no_pedido', _base_no_pedido,
      'pedidos_no_pedido', _pedidos_no_ped,
      'taxa_do_dinheiro_no_pedido', _taxa_din_ped,
      'taxa_do_dinheiro_agora', _taxa_din_agora,
      'rende_mais_percentual', _rende_pct,
      'rende_mais_no_pedido', _rende_ped,
      'rende_mais_agora', _rende_agora,
      'rende_mais_segurado', public.rende_mais_segurado(_p.event_id),
      'aporte_descontado_no_pedido', _aporte_ped,
      'aporte_descontado_agora', _aporte_agora,
      'pagos_antes', _pagos_antes,
      'repasses_antes', _repasses_antes,
      'disponivel_no_pedido', round(_disponivel, 2),
      'este_pedido', _p.net_amount,
      'diferenca', _diferenca,
      'conta_bate', abs(_diferenca) <= 0.01,
      'base_agora', _base_agora,
      'vendido_depois', round(_base_agora - _base_no_pedido, 2),
      'saldo_depois', _saldo_depois) end,
    'conta', jsonb_build_object(
      'pix', _snap->>'pix_key',
      'banco', _snap->>'bank_name',
      'agencia', _snap->>'agency',
      'conta', _snap->>'account_number',
      'tipo', _snap->>'account_type',
      'titular', _snap->>'account_holder_name',
      'documento_titular', _snap->>'account_holder_document',
      'titular_bate', _titular_bate,
      'pix_mudou', _pix_mudou,
      'anterior', case when _ant is null then null else jsonb_build_object(
        'pix', _ant->>'pix_key', 'titular', _ant->>'account_holder_name',
        'documento_titular', _ant->>'account_holder_document', 'banco', _ant->>'bank_name') end),
    'alertas', to_jsonb(_alertas),
    'pede_motivo', ('titular_diferente' = any(_alertas)) or ('pix_mudou' = any(_alertas)),
    'baixa', case when _baixa.created_at is null then null else jsonb_build_object(
      'em', _baixa.created_at,
      'via', coalesce(_baixa.metadata->>'via', 'site'),
      'quem', _baixa.metadata->>'quem',
      'pagar_mesmo_assim', _baixa.metadata->>'pagar_mesmo_assim',
      'nota_interna', _baixa.metadata->>'motivo') end
  );
end;
$$;

-- As linhas que formam o valor do repasse. OS-418: o Rende Mais em linha própria
-- (a parte até a hora do pedido e a de depois) e cada desconto do aporte numa
-- linha negativa. As linhas novas trazem `rende_mais: true` ou `aporte: true`;
-- a soma das linhas `no_pedido` continua igual à `base_no_pedido` do extrato.
create or replace function public.gestao_repasse_pedidos(p_payout_id uuid)
returns jsonb
language sql
stable security definer
set search_path = public
as $$
  with p as (
    select q.*, least(q.created_at, coalesce(q.paid_at, q.created_at)) as momento
      from public.payouts q
     where q.id = p_payout_id
  ),
  rm as (
    select p.momento,
           public.rende_mais_do_evento(p.event_id, p.momento) as no_pedido,
           public.rende_mais_do_evento(p.event_id)            as agora,
           public.rende_mais_percentual(p.event_id)           as pct
      from p
     where p.event_id is not null
  )
  select coalesce(jsonb_agg(x.linha order by x.em), '[]'::jsonb)
    from (
      -- O que passou pelo nosso caixa: valor do ingresso para o produtor.
      select o.created_at as em,
             jsonb_build_object(
               'id', o.id,
               'codigo', upper(left(o.id::text, 8)),
               'em', o.created_at,
               'comprador', o.customer_name,
               'meio', lower(coalesce(nullif(o.manual_payment_method, ''), o.payment_method, '')),
               'origem', coalesce(o.sale_origin, 'online'),
               'valor', public.order_producer_value(o),
               'no_pedido', o.created_at <= p.momento) as linha
        from p
        join public.orders o on o.event_id = p.event_id
       where o.status in ('paid', 'completed')
         and coalesce(o.sale_origin, 'online') not in ('courtesy', 'manual')
         and lower(coalesce(o.payment_method, '')) not in ('cash', 'dinheiro')
         and lower(coalesce(o.manual_payment_method, '')) <> 'dinheiro'
      union all
      -- OS-416: a taxa cobrada no dinheiro ficou com o produtor e sai do repasse.
      select o.created_at,
             jsonb_build_object(
               'id', o.id,
               'codigo', upper(left(o.id::text, 8)),
               'em', o.created_at,
               'comprador', o.customer_name,
               'meio', lower(coalesce(nullif(o.manual_payment_method, ''), o.payment_method, '')),
               'origem', coalesce(o.sale_origin, 'online'),
               'valor', - public.taxa_do_dinheiro_do_pedido(o),
               'taxa_do_dinheiro', true,
               'no_pedido', o.created_at <= p.momento)
        from p
        join public.orders o on o.event_id = p.event_id
       where o.status in ('paid', 'completed')
         and coalesce(o.sale_origin, 'online') <> 'courtesy'
         and public.taxa_do_dinheiro_do_pedido(o) > 0
      union all
      -- OS-418: o Rende Mais dos pedidos até a hora do pedido de repasse.
      select rm.momento,
             jsonb_build_object(
               'id', 'rende-mais-no-pedido',
               'codigo', 'RENDE+',
               'em', rm.momento,
               'comprador', 'Rende Mais',
               'meio', 'rende mais',
               'origem', 'rende_mais',
               'valor', rm.no_pedido,
               'rende_mais', true,
               'no_pedido', true)
        from rm
       where rm.no_pedido <> 0
      union all
      -- OS-418: o Rende Mais que entrou depois (vendas novas ou adesão ligada depois).
      select now(),
             jsonb_build_object(
               'id', 'rende-mais-depois',
               'codigo', 'RENDE+',
               'em', now(),
               'comprador', 'Rende Mais',
               'meio', 'rende mais',
               'origem', 'rende_mais',
               'valor', rm.agora - rm.no_pedido,
               'rende_mais', true,
               'no_pedido', false)
        from rm
       where rm.agora - rm.no_pedido <> 0
      union all
      -- OS-418: cada desconto do aporte, em linha negativa.
      select d.em,
             jsonb_build_object(
               'id', d.id,
               'codigo', 'APORTE',
               'em', d.em,
               'comprador', 'Aporte descontado',
               'meio', 'aporte',
               'origem', 'aporte',
               'valor', - d.valor,
               'juros', d.juros,
               'principal', d.principal,
               'aporte', true,
               'no_pedido', d.em <= p.momento)
        from p
        join public.aporte_descontos d on d.event_id = p.event_id
    ) x;
$$;

-- OS-417 + OS-418: produtora travada pela casa OU com saldo devedor de aporte não
-- pede saque. É a mesma trava e a mesma frase; a de aporte liga e desliga sozinha.
create or replace function public.pendencias_de_repasse(_producer_profile_id uuid, _user_id uuid)
returns text[]
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _p        text[] := array[]::text[];
  _doc      text;
  _tem      boolean;
  _titular  text;
begin
  -- OS-417: produtora travada pela casa não pede saque nenhum.
  -- OS-418: com saldo devedor de aporte, também não (a casa gera o repasse e o
  -- aporte sai primeiro). Zerado, a trava some sozinha.
  if exists (select 1 from public.travas_de_saque t
              where t.producer_profile_id = _producer_profile_id)
     or public.aporte_saldo_da_produtora(_producer_profile_id) > 0.005 then
    _p := array_append(_p, 'saque_travado');
  end if;

  select regexp_replace(coalesce(pp.document, ''), '[^0-9]', '', 'g')
    into _doc
    from public.producer_profiles pp
   where pp.id = _producer_profile_id;

  if coalesce(_doc, '') = '' then
    _p := array_append(_p, 'missing_document');
  elsif not public.documento_valido(_doc) then
    _p := array_append(_p, 'invalid_document');
  end if;

  select true, b.account_holder_document
    into _tem, _titular
    from public.producer_bank_accounts b
   where b.user_id = _user_id
   limit 1;

  if _tem is null then
    _p := array_append(_p, 'no_bank_account');
  elsif not public.documento_valido(_titular) then
    -- Conta existe, mas sem o CPF/CNPJ do titular (ou com número errado).
    -- O titular pode ser qualquer pessoa: só não pode ficar sem saber quem é.
    _p := array_append(_p, 'missing_holder_document');
  end if;

  return _p;
end;
$$;

-- A casa gera o repasse de um evento. OS-418: o aporte sai PRIMEIRO. Antes de
-- abrir o pedido, o saldo devedor dos aportes que este evento pode pagar (o do
-- evento e os sem evento, do mais antigo ao mais novo), com os juros até hoje,
-- sai do disponível e fica gravado em `aporte_descontos`.
--   _valor nulo = tudo o que sobrar depois do aporte;
--   _valor 0    = só descontar o aporte, sem pedido de repasse;
--   _valor > 0  = esse valor, que não passa do que sobrar.
-- Recusou, nada fica gravado (nem o desconto).
create or replace function public.casa_pedir_repasse(_event_id uuid, _valor numeric, _motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _event       record;
  _disponivel  numeric;
  _resta       numeric;
  _pedido      numeric;
  _desconto    numeric := 0;
  _bank        jsonb;
  _payout_id   uuid;
  _hoje        date := (now() at time zone 'America/Sao_Paulo')::date;
  _a           record;
  _s           record;
  _tira        numeric;
  _juros_tot   numeric;
  _juros       numeric;
  _lista       jsonb := '[]'::jsonb;
  _d           jsonb;
begin
  if coalesce(btrim(_motivo), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'motivo_obrigatorio');
  end if;
  if _valor is not null and _valor < 0 then
    return jsonb_build_object('ok', false, 'error', 'valor_invalido');
  end if;

  select id, producer_id, producer_profile_id into _event
    from public.events where id = _event_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'event_not_found');
  end if;
  if _event.producer_profile_id is null then
    return jsonb_build_object('ok', false, 'error', 'event_sem_produtora');
  end if;

  -- Dois repasses da mesma produtora ao mesmo tempo não descontam o aporte duas vezes.
  perform 1 from public.aportes a
   where a.producer_profile_id = _event.producer_profile_id
     and a.cancelado_em is null
   for update;

  _disponivel := public.base_de_repasse(_event_id)
    - (select coalesce(sum(net_amount), 0) from public.payouts
        where event_id = _event_id and status in ('paid', 'requested'));
  -- Em centavos desde já: cada desconto fecha exato (valor = juros + principal).
  _resta := round(greatest(_disponivel, 0), 2);

  for _a in
    select a.id
      from public.aportes a
     where a.producer_profile_id = _event.producer_profile_id
       and a.cancelado_em is null
       and (a.event_id is null or a.event_id = _event_id)
     order by a.concedido_em, a.registrado_em, a.id
  loop
    exit when _resta <= 0;
    select * into _s from public.aporte_situacao(_a.id, _hoje);
    continue when _s.saldo <= 0;
    _tira      := least(_resta, _s.saldo);
    _juros_tot := _s.juros_pendentes + _s.juros_correndo;
    _juros     := least(_tira, _juros_tot);
    _lista := _lista || jsonb_build_array(jsonb_build_object(
      'aporte_id', _a.id, 'dia', _hoje, 'dias', _s.dias,
      'juros_do_periodo', _s.juros_correndo, 'juros', _juros,
      'principal', _tira - _juros, 'valor', _tira,
      'saldo_antes', _s.saldo, 'saldo_depois', _s.saldo - _tira));
    _desconto := _desconto + _tira;
    _resta    := _resta - _tira;
  end loop;

  _pedido := coalesce(_valor, _resta);
  if round(_pedido, 2) > round(_resta, 2) then
    return jsonb_build_object('ok', false, 'error', 'valor_maior_que_disponivel',
                              'disponivel', round(_resta, 2),
                              'desconto_do_aporte', round(_desconto, 2));
  end if;
  if _pedido <= 0 and _desconto <= 0 then
    return jsonb_build_object('ok', false,
                              'error', case when _valor = 0 then 'nada_a_descontar' else 'no_available_balance' end,
                              'disponivel', round(_resta, 2));
  end if;

  if _pedido > 0 then
    select to_jsonb(b.*) into _bank
      from public.producer_bank_accounts b
     where b.user_id = _event.producer_id
     limit 1;
    if _bank is null then
      return jsonb_build_object('ok', false, 'error', 'no_bank_account');
    end if;

    insert into public.payouts (
      producer_profile_id, event_id,
      gross_amount, platform_fee, net_amount,
      status, period_start, period_end,
      bank_account_snapshot
    ) values (
      _event.producer_profile_id, _event_id,
      round(_pedido, 2), 0, round(_pedido, 2),
      'requested', now(), now(),
      _bank
    )
    returning id into _payout_id;

    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values ('95628c4a-8040-44ed-83c5-d6a5b8793926', 'payout_requested_by_house', 'payout', _payout_id,
            jsonb_build_object('event_id', _event_id, 'valor', round(_pedido, 2),
                               'disponivel', round(_disponivel, 2),
                               'desconto_do_aporte', round(_desconto, 2),
                               'motivo', btrim(_motivo)));
  end if;

  for _d in select * from jsonb_array_elements(_lista) loop
    insert into public.aporte_descontos (aporte_id, event_id, dia, dias, juros_do_periodo,
                                         juros, principal, valor, payout_id, motivo)
    values ((_d->>'aporte_id')::uuid, _event_id, (_d->>'dia')::date, (_d->>'dias')::integer,
            (_d->>'juros_do_periodo')::numeric, (_d->>'juros')::numeric,
            (_d->>'principal')::numeric, (_d->>'valor')::numeric, _payout_id, btrim(_motivo));

    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values ('95628c4a-8040-44ed-83c5-d6a5b8793926', 'aporte_descontado', 'aporte', (_d->>'aporte_id')::uuid,
            _d || jsonb_build_object('event_id', _event_id, 'payout_id', _payout_id, 'motivo', btrim(_motivo)));
  end loop;

  return jsonb_build_object('ok', true, 'payout_id', _payout_id, 'valor', round(greatest(_pedido, 0), 2),
                            'disponivel', round(_disponivel, 2),
                            'desconto_do_aporte', round(_desconto, 2),
                            'descontos', _lista);
exception
  when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'already_requested');
end;
$$;


-- ── 5. A casa liga, registra, cancela e desliga ─────────────────────────────

create or replace function public.casa_liberar_rende_mais(
  _producer_profile_id uuid,
  _percentual          numeric,
  _motivo              text,
  _quem                text,
  _event_id            uuid default null,
  _vale_de             date default null,
  _vale_ate            date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _id      uuid;
  _eventos jsonb;
begin
  if coalesce(btrim(_motivo), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'motivo_obrigatorio');
  end if;
  if coalesce(btrim(_quem), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'quem_obrigatorio');
  end if;
  if _percentual is null or _percentual <= 0 or _percentual > 20 then
    return jsonb_build_object('ok', false, 'error', 'percentual_invalido');
  end if;
  if not exists (select 1 from public.producer_profiles where id = _producer_profile_id) then
    return jsonb_build_object('ok', false, 'error', 'producer_not_found');
  end if;
  -- Decisão do Gabriel de 01/12: "Só por evento nesta versão".
  if _event_id is null or _vale_de is not null or _vale_ate is not null then
    return jsonb_build_object('ok', false, 'error', 'so_por_evento_nesta_versao');
  end if;
  if _vale_de is not null and _vale_ate is not null and _vale_ate < _vale_de then
    return jsonb_build_object('ok', false, 'error', 'periodo_invalido');
  end if;
  if _event_id is not null and not exists (
       select 1 from public.events e
        where e.id = _event_id and e.producer_profile_id = _producer_profile_id) then
    return jsonb_build_object('ok', false, 'error', 'evento_de_outra_produtora');
  end if;

  insert into public.rende_mais_adesoes (producer_profile_id, percentual, event_id, vale_de, vale_ate,
                                         motivo, liberada_por)
  values (_producer_profile_id, round(_percentual, 2), _event_id, _vale_de, _vale_ate,
          btrim(_motivo), left(btrim(_quem), 200))
  returning id into _id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'event_id', e.id, 'titulo', e.title, 'data', e.date,
           'percentual', public.rende_mais_percentual(e.id),
           'rende_mais', public.rende_mais_acumulado(e.id),
           'no_repasse', public.rende_mais_do_evento(e.id)) order by e.date), '[]'::jsonb)
    into _eventos
    from public.events e
   where e.producer_profile_id = _producer_profile_id
     and public.rende_mais_percentual(e.id) > 0;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values ('95628c4a-8040-44ed-83c5-d6a5b8793926', 'rende_mais_liberado', 'producer_profile', _producer_profile_id,
          jsonb_build_object('adesao_id', _id, 'percentual', round(_percentual, 2), 'event_id', _event_id,
                             'vale_de', _vale_de, 'vale_ate', _vale_ate,
                             'motivo', btrim(_motivo), 'quem', left(btrim(_quem), 200)));

  return jsonb_build_object('ok', true, 'adesao_id', _id, 'eventos', _eventos);
end;
$$;

create or replace function public.casa_desligar_rende_mais(_adesao_id uuid, _motivo text, _quem text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _a public.rende_mais_adesoes%rowtype;
begin
  if coalesce(btrim(_motivo), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'motivo_obrigatorio');
  end if;
  if coalesce(btrim(_quem), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'quem_obrigatorio');
  end if;
  select * into _a from public.rende_mais_adesoes where id = _adesao_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'adesao_not_found');
  end if;
  if _a.desligada_em is not null then
    return jsonb_build_object('ok', false, 'error', 'ja_desligada');
  end if;

  update public.rende_mais_adesoes
     set desligada_em = now(), desligada_por = left(btrim(_quem), 200), desligada_motivo = btrim(_motivo)
   where id = _adesao_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values ('95628c4a-8040-44ed-83c5-d6a5b8793926', 'rende_mais_desligado', 'producer_profile', _a.producer_profile_id,
          jsonb_build_object('adesao_id', _adesao_id, 'percentual', _a.percentual,
                             'motivo', btrim(_motivo), 'quem', left(btrim(_quem), 200)));

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.casa_registrar_aporte(
  _producer_profile_id uuid,
  _valor               numeric,
  _concedido_em        date,
  _quem                text,
  _taxa_mensal         numeric default 4,
  _event_id            uuid default null,
  _nota                text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _id      uuid;
  _abertos jsonb;
begin
  if coalesce(btrim(_quem), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'quem_obrigatorio');
  end if;
  if _valor is null or _valor <= 0 then
    return jsonb_build_object('ok', false, 'error', 'valor_invalido');
  end if;
  if _taxa_mensal is null or _taxa_mensal < 0 or _taxa_mensal > 20 then
    return jsonb_build_object('ok', false, 'error', 'taxa_invalida');
  end if;
  if _concedido_em is null then
    return jsonb_build_object('ok', false, 'error', 'data_obrigatoria');
  end if;
  if not exists (select 1 from public.producer_profiles where id = _producer_profile_id) then
    return jsonb_build_object('ok', false, 'error', 'producer_not_found');
  end if;
  if _event_id is not null and not exists (
       select 1 from public.events e
        where e.id = _event_id and e.producer_profile_id = _producer_profile_id) then
    return jsonb_build_object('ok', false, 'error', 'evento_de_outra_produtora');
  end if;

  insert into public.aportes (producer_profile_id, event_id, valor, taxa_mensal, concedido_em, nota, registrado_por)
  values (_producer_profile_id, _event_id, round(_valor, 2), _taxa_mensal, _concedido_em,
          nullif(btrim(coalesce(_nota, '')), ''), left(btrim(_quem), 200))
  returning id into _id;

  -- Pedidos de saque que já estavam abertos não são mexidos: a casa decide.
  select coalesce(jsonb_agg(jsonb_build_object(
           'payout_id', p.id, 'event_id', p.event_id, 'valor', p.net_amount, 'pedido_em', p.created_at)), '[]'::jsonb)
    into _abertos
    from public.payouts p
   where p.producer_profile_id = _producer_profile_id
     and p.status = 'requested';

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values ('95628c4a-8040-44ed-83c5-d6a5b8793926', 'aporte_registrado', 'aporte', _id,
          jsonb_build_object('producer_profile_id', _producer_profile_id, 'event_id', _event_id,
                             'valor', round(_valor, 2), 'taxa_mensal', _taxa_mensal,
                             'concedido_em', _concedido_em, 'nota', _nota,
                             'quem', left(btrim(_quem), 200), 'pedidos_abertos', _abertos));

  return jsonb_build_object('ok', true, 'aporte_id', _id,
                            'saldo_hoje', (select s.saldo from public.aporte_situacao(_id) s),
                            'pedidos_abertos', _abertos);
end;
$$;

-- Cancelar é para registro errado: só antes de qualquer desconto.
create or replace function public.casa_cancelar_aporte(_aporte_id uuid, _motivo text, _quem text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _a public.aportes%rowtype;
begin
  if coalesce(btrim(_motivo), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'motivo_obrigatorio');
  end if;
  if coalesce(btrim(_quem), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'quem_obrigatorio');
  end if;
  select * into _a from public.aportes where id = _aporte_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'aporte_not_found');
  end if;
  if _a.cancelado_em is not null then
    return jsonb_build_object('ok', false, 'error', 'ja_cancelado');
  end if;
  if exists (select 1 from public.aporte_descontos d where d.aporte_id = _aporte_id) then
    return jsonb_build_object('ok', false, 'error', 'aporte_com_desconto');
  end if;

  update public.aportes
     set cancelado_em = now(), cancelado_por = left(btrim(_quem), 200), cancelado_motivo = btrim(_motivo)
   where id = _aporte_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values ('95628c4a-8040-44ed-83c5-d6a5b8793926', 'aporte_cancelado', 'aporte', _aporte_id,
          jsonb_build_object('producer_profile_id', _a.producer_profile_id, 'valor', _a.valor,
                             'motivo', btrim(_motivo), 'quem', left(btrim(_quem), 200)));

  return jsonb_build_object('ok', true);
end;
$$;


-- A casa corrige o fim do evento para o Rende Mais (decisão do Gabriel de 30/11:
-- "Esperar a maior data, a casa corrige"): quando a data do evento foi corrigida
-- para trás, o Rende Mais espera a maior data já registrada até a casa corrigir
-- aqui. Aceita voltar a data; não aceita antes da data que o evento tem hoje. O que
-- já entrou num repasse continua no piso do livro (nunca vira dívida).
create or replace function public.casa_corrigir_fim_do_evento(_event_id uuid, _fim date, _motivo text, _quem text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _e     record;
  _antes date;
begin
  if coalesce(btrim(_motivo), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'motivo_obrigatorio');
  end if;
  if coalesce(btrim(_quem), '') = '' then
    return jsonb_build_object('ok', false, 'error', 'quem_obrigatorio');
  end if;
  if _fim is null then
    return jsonb_build_object('ok', false, 'error', 'data_obrigatoria');
  end if;
  select id, date, end_date into _e from public.events where id = _event_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'event_not_found');
  end if;
  if coalesce(_e.end_date, _e.date) is not null and _fim < coalesce(_e.end_date, _e.date) then
    return jsonb_build_object('ok', false, 'error', 'data_antes_da_data_do_evento',
                              'data_do_evento', coalesce(_e.end_date, _e.date));
  end if;

  select f.maior_fim into _antes from public.rende_mais_fim_do_evento f where f.event_id = _event_id for update;

  insert into public.rende_mais_fim_do_evento as f (event_id, maior_fim, primeira_data)
  values (_event_id, _fim, _e.date)
  on conflict (event_id) do update set maior_fim = excluded.maior_fim, atualizado_em = now();

  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values ('95628c4a-8040-44ed-83c5-d6a5b8793926', 'rende_mais_fim_corrigido', 'event', _event_id,
          jsonb_build_object('fim_antes', _antes, 'fim_depois', _fim,
                             'data_do_evento', coalesce(_e.end_date, _e.date),
                             'motivo', btrim(_motivo), 'quem', left(btrim(_quem), 200)));

  return jsonb_build_object('ok', true, 'fim_antes', _antes, 'fim_depois', _fim,
                            'rende_mais_no_repasse', public.rende_mais_do_evento(_event_id),
                            'rende_mais_segurado', public.rende_mais_segurado(_event_id));
end;
$$;


-- ── 6. O painel do produtor ─────────────────────────────────────────────────

-- O que o produtor logado vê: o Rende Mais de cada evento dele (só os com adesão
-- ligada ou com aporte descontado) e os aportes da produtora, com o saldo de hoje.
-- Sem adesão e sem aporte: listas vazias (nada aparece no painel).
create or replace function public.meu_rende_mais_e_aporte()
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  _uid      uuid := auth.uid();
  _eventos  jsonb;
  _aportes  jsonb;
begin
  if _uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;

  select coalesce(jsonb_agg(x.linha order by x.data desc), '[]'::jsonb)
    into _eventos
    from (
      select e.date as data,
             jsonb_build_object(
               'event_id', e.id,
               'percentual', public.rende_mais_percentual(e.id),
               -- o que o evento já juntou; entra no repasse só depois do fim do evento
               -- o total do evento: o que entrou no repasse mais o que está segurado
               'rende_mais', public.rende_mais_do_evento(e.id) + public.rende_mais_segurado(e.id),
               'rende_mais_no_repasse', public.rende_mais_do_evento(e.id),
               'rende_mais_segurado', public.rende_mais_segurado(e.id),
               'evento_acabou', public._evento_acabou(e.id),
               'fim_do_evento', public._fim_do_evento(e.id),
               'aporte_descontado', public.aporte_descontado_do_evento(e.id)) as linha
        from public.events e
       where e.producer_id = _uid
         and (public.rende_mais_percentual(e.id) > 0
              or public.rende_mais_do_evento(e.id) > 0
              or exists (select 1 from public.aporte_descontos d where d.event_id = e.id))
    ) x;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id,
           'valor', a.valor,
           'taxa_mensal', a.taxa_mensal,
           'concedido_em', a.concedido_em,
           'event_id', a.event_id,
           'evento', (select ev.title from public.events ev where ev.id = a.event_id),
           'descontado', (select coalesce(sum(d.valor), 0) from public.aporte_descontos d where d.aporte_id = a.id),
           'saldo_hoje', s.saldo) order by a.concedido_em), '[]'::jsonb)
    into _aportes
    from public.aportes a
    cross join lateral public.aporte_situacao(a.id) s
   where a.cancelado_em is null
     and a.producer_profile_id in (
           select e.producer_profile_id from public.events e
            where e.producer_id = _uid and e.producer_profile_id is not null
           union
           select pp.id from public.producer_profiles pp where pp.owner_user_id = _uid);

  return jsonb_build_object('ok', true, 'eventos', _eventos, 'aportes', _aportes);
end;
$$;


-- ── 7. Permissões ───────────────────────────────────────────────────────────
-- Função nova nasce aberta para anon e authenticated no Supabase: fechar todas.
-- Só o painel (`meu_rende_mais_e_aporte`) fica para authenticated.

revoke all on function public.rende_mais_percentual(uuid, timestamptz)        from public, anon, authenticated;
revoke all on function public._rende_mais_sobre(numeric, numeric)              from public, anon, authenticated;
revoke all on function public.rende_mais_do_evento(uuid, timestamptz)          from public, anon, authenticated;
revoke all on function public.rende_mais_acumulado(uuid, timestamptz)          from public, anon, authenticated;
revoke all on function public._evento_acabou(uuid, timestamptz)                from public, anon, authenticated;
revoke all on function public._rende_mais_pela_regra(uuid, timestamptz)        from public, anon, authenticated;
revoke all on function public._fim_do_evento(uuid)                             from public, anon, authenticated;
revoke all on function public.rende_mais_segurado(uuid, timestamptz)           from public, anon, authenticated;
revoke all on function public.aporte_descontado_do_evento(uuid, timestamptz)   from public, anon, authenticated;
revoke all on function public.aporte_situacao(uuid, date)                      from public, anon, authenticated;
revoke all on function public.aporte_saldo_da_produtora(uuid, date)            from public, anon, authenticated;
revoke all on function public.casa_liberar_rende_mais(uuid, numeric, text, text, uuid, date, date) from public, anon, authenticated;
revoke all on function public.casa_desligar_rende_mais(uuid, text, text)       from public, anon, authenticated;
revoke all on function public.casa_registrar_aporte(uuid, numeric, date, text, numeric, uuid, text) from public, anon, authenticated;
revoke all on function public.casa_cancelar_aporte(uuid, text, text)           from public, anon, authenticated;
revoke all on function public.casa_corrigir_fim_do_evento(uuid, date, text, text) from public, anon, authenticated;
revoke all on function public.meu_rende_mais_e_aporte()                        from public, anon;

grant execute on function public.rende_mais_percentual(uuid, timestamptz)      to service_role;
grant execute on function public._rende_mais_sobre(numeric, numeric)            to service_role;
grant execute on function public.rende_mais_do_evento(uuid, timestamptz)        to service_role;
grant execute on function public.rende_mais_acumulado(uuid, timestamptz)        to service_role;
grant execute on function public._evento_acabou(uuid, timestamptz)              to service_role;
grant execute on function public._rende_mais_pela_regra(uuid, timestamptz)      to service_role;
grant execute on function public._fim_do_evento(uuid)                           to service_role;
grant execute on function public.rende_mais_segurado(uuid, timestamptz)         to service_role;
grant execute on function public.aporte_descontado_do_evento(uuid, timestamptz) to service_role;
grant execute on function public.aporte_situacao(uuid, date)                    to service_role;
grant execute on function public.aporte_saldo_da_produtora(uuid, date)          to service_role;
grant execute on function public.casa_liberar_rende_mais(uuid, numeric, text, text, uuid, date, date) to service_role;
grant execute on function public.casa_desligar_rende_mais(uuid, text, text)     to service_role;
grant execute on function public.casa_registrar_aporte(uuid, numeric, date, text, numeric, uuid, text) to service_role;
grant execute on function public.casa_cancelar_aporte(uuid, text, text)         to service_role;
grant execute on function public.casa_corrigir_fim_do_evento(uuid, date, text, text) to service_role;
grant execute on function public.meu_rende_mais_e_aporte()                      to authenticated, service_role;

-- As recriadas por `create or replace` guardam as permissões que já tinham
-- (`base_de_repasse`, `gestao_repasse_*`, `pendencias_de_repasse` e
-- `casa_pedir_repasse` só para service_role). Repetidas aqui de propósito.
revoke all on function public.base_de_repasse(uuid)                 from public, anon, authenticated;
revoke all on function public.gestao_repasse_extrato(uuid)          from public, anon, authenticated;
revoke all on function public.gestao_repasse_pedidos(uuid)          from public, anon, authenticated;
revoke all on function public.pendencias_de_repasse(uuid, uuid)     from public, anon, authenticated;
revoke all on function public.casa_pedir_repasse(uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.base_de_repasse(uuid)               to service_role;
grant execute on function public.gestao_repasse_extrato(uuid)        to service_role;
grant execute on function public.gestao_repasse_pedidos(uuid)        to service_role;
grant execute on function public.pendencias_de_repasse(uuid, uuid)   to service_role;
grant execute on function public.casa_pedir_repasse(uuid, numeric, text) to service_role;

-- Comentários das funções recriadas por `create or replace` (o texto antigo ficou velho).
comment on function public.base_de_repasse(uuid) is
  'O que a FestPag custodiou e deve repassar num evento. Fonte unica: o request_payout e o aviso de repasse leem daqui. Fora: cortesia, venda manual e dinheiro (e a taxa do dinheiro, OS-416). OS-418: mais o Rende Mais depois do fim do evento, menos o aporte descontado.';
comment on function public.pendencias_de_repasse(uuid, uuid) is
  'O que falta para a produtora pedir repasse: saque_travado (OS-417 ou saldo devedor de aporte, OS-418; sempre primeiro), missing_document, invalid_document, no_bank_account, missing_holder_document. Vazio = pode pedir.';
