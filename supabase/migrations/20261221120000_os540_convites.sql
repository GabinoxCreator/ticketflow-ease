-- Convite de convidados sem CPF e sem conta (OS-540, Rio Bossa Nossa, 21/12/2026).
--
-- O festival é só de convidados (22 a 24/01/2027). A produção pediu um teste do convite
-- por e-mail e, depois, o disparo. Decisões do Gabriel (01/12 e 21/12): o convidado
-- confirma com nome, e-mail e celular, SEM CPF, SEM senha e sem conta; a facial é
-- oferecida a todos, sempre com aceite, e fica guardada até a pessoa pedir para apagar;
-- o QR Code vai sempre junto, como segunda opção de entrada; um evento por dia, e quem
-- tem o passaporte usa o mesmo QR Code e a mesma facial nos três.
--
-- Desenho inteiro: `_docs/os540-rio-bossa-nossa/desenho.md` (raiz do workspace).
--
-- O que esta migration faz (só acrescenta):
--   1) Sete tabelas novas `convite_*`, todas FECHADAS: RLS ligada, nenhuma regra, nenhuma
--      permissão para `anon` e `authenticated`. Só a chave de servidor (as edges `convite`
--      e `convite-admin`) lê e escreve. Mesmo padrão de `links_de_venda` e `alunos_lista`.
--   2) `convite_confirmar`: a emissão inteira numa transação só (reserva a vaga, cria o
--      pedido de cortesia, o ingresso, promove pela `apply_order_approved` e grava o
--      vínculo). Deu errado no meio, desfaz tudo: não sobra pedido pendente.
--   3) `convite_ver` (o que a página mostra, e o toque no link), `convite_recusar`
--      ("não vou poder ir") e as duas funções do envio (`convite_proximo_envio` e
--      `convite_reservar_reenvio`), que marcam ANTES de mandar para duas chamadas não
--      mandarem o mesmo e-mail em dobro.
--
-- O que esta migration NÃO faz, de propósito:
--   • Nenhuma coluna, índice, gatilho ou trava de `orders`, `tickets` ou `event_lots` muda.
--     O pedido do convidado nasce como a cortesia que a casa já emite: `sale_origin` e
--     `payment_method` 'courtesy', total zero, `user_id` e `customer_cpf` vazios.
--   • `retirada_publica` NUNCA entra em lote do convite (abriria o link antigo
--     `/cortesia/<evento>` para qualquer conta). A cota de cada lista em cada dia é um lote
--     ESCONDIDO de preço zero (`event_lots.escondido`, OS-405), que toda venda normal recusa.
--   • Nada em `order_email_notifications`: o e-mail do convite fica em `convite_envios`
--     (o vigia do e-mail só lê a outra, e uma lista com endereço errado daria alarme falso).
--   • Nenhum cofre novo: a foto fica no cofre privado que já existe (`facial-photos`), na
--     pasta `convidados/`. Nunca na raiz (a limpeza de órfãs olha os `<uuid>.jpg` da raiz).
--     Não vai para o Marcel, nem para a carteira, nem para `facial_descriptors`.
--
-- ⚠️ ORDEM DA SUBIDA: esta migration ANTES das edges `convite` e `convite-admin`. Fora de
-- ordem, só a rota nova `/convite/<token>` mostra erro; nada do que existe depende disto.

-- ---------------------------------------------------------------------------------------
-- 1) As tabelas
-- ---------------------------------------------------------------------------------------

-- O festival.
create table if not exists public.convite_campanhas (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null,
  -- Conta dona (a do produtor do festival). Na etapa 1 só a casa mexe; na etapa 2 é por
  -- aqui que a equipe da produção abre o painel.
  dono_user_id    uuid,
  -- Visual. Trocar a arte é mudar este campo: não pede publicação.
  arte_url        text,
  logo_url        text,
  cor_primaria    text not null default '#E8C235',
  cor_fundo       text not null default '#0E1A24',
  cor_apoio       text not null default '#A89073',
  -- Ex.: "Petrobras apresenta".
  patrocinador    text,
  -- Ex.: "Praia de Ipanema, Rio de Janeiro".
  local           text,
  -- Textos que mudam por festival, sem publicação. Chaves lidas hoje pelos e-mails:
  -- `nome_com_artigo` ("o Rio Bossa Nossa"), `assunto_convite`, `assunto_ingresso`, `quando`.
  textos          jsonb not null default '{}'::jsonb,
  -- Quem aparece mandando o e-mail (só o nome; o endereço é o do domínio verificado) e
  -- para onde vai a resposta do convidado, se ele responder.
  remetente_nome  text not null,
  responder_para  text,
  ativa           boolean not null default true,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  constraint convite_campanhas_textos_objeto check (jsonb_typeof(textos) = 'object')
);

comment on table public.convite_campanhas is
  'Convite de convidados sem CPF (OS-540): o festival, o visual e o remetente dos e-mails. Fechada: só a chave de servidor.';

-- Cada lista ou link.
create table if not exists public.convite_listas (
  id             uuid primary key default gen_random_uuid(),
  campanha_id    uuid not null references public.convite_campanhas(id) on delete restrict,
  nome           text not null,
  -- 'nomes' = link pessoal, um por convidado (a lista do Emerson, o teste).
  -- 'aberta' = link compartilhado com cota por dia (Petrobras 80 por dia). Etapa 2.
  tipo           text not null default 'nomes',
  -- Token do link compartilhado. Só a lista 'aberta' tem.
  token          text unique,
  -- Quantos acompanhantes cada convidado pode indicar (etapa 2).
  acompanhantes  integer not null default 0,
  -- O convidado marca o dia (a lista do Emerson)? Senão, vale para todos os dias da lista.
  marca_dias     boolean not null default false,
  ativa          boolean not null default true,
  -- Toques no link compartilhado (sem pessoa). O toque do link pessoal fica no convidado.
  toques         integer not null default 0,
  criado_em      timestamptz not null default now(),
  constraint convite_listas_tipo check (tipo in ('nomes', 'aberta')),
  constraint convite_listas_acompanhantes check (acompanhantes between 0 and 5),
  constraint convite_listas_token_da_aberta check (tipo <> 'aberta' or token is not null)
);

comment on table public.convite_listas is
  'Lista de convidados ou link compartilhado de uma campanha de convite (OS-540). Fechada: só a chave de servidor.';

create index if not exists convite_listas_campanha on public.convite_listas (campanha_id);

-- Em quais eventos a lista vale, e de qual lote escondido sai a vaga (a cota é a
-- quantidade do lote). Lista de um dia = uma linha. Passaporte = três linhas.
create table if not exists public.convite_lista_eventos (
  id         uuid primary key default gen_random_uuid(),
  lista_id   uuid not null references public.convite_listas(id) on delete cascade,
  event_id   uuid not null references public.events(id) on delete cascade,
  lot_id     uuid not null references public.event_lots(id) on delete cascade,
  criado_em  timestamptz not null default now(),
  constraint convite_lista_eventos_um_por_evento unique (lista_id, event_id),
  -- Um lote, uma lista: a cota de uma lista não é comida por outra.
  constraint convite_lista_eventos_lote_de_uma_lista unique (lot_id)
);

comment on table public.convite_lista_eventos is
  'Eventos em que a lista de convite vale e o lote escondido de preço zero de onde sai a vaga (OS-540).';

-- O lote do convite tem de ser do evento, ESCONDIDO, de preço zero, com teto e sem
-- `retirada_publica`. Conferido aqui, na hora de ligar a lista ao lote, e de novo na
-- emissão (`convite_confirmar`), porque o lote pode mudar depois.
create or replace function public.convite_lista_evento_confere()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lote record;
begin
  select event_id, price, escondido, retirada_publica, total_quantity
    into v_lote
    from public.event_lots
   where id = new.lot_id;
  if not found then
    raise exception 'Lote do convite não existe';
  end if;
  if v_lote.event_id <> new.event_id then
    raise exception 'O lote do convite não é deste evento';
  end if;
  if not coalesce(v_lote.escondido, false) then
    raise exception 'O lote do convite tem de ser escondido (event_lots.escondido)';
  end if;
  if coalesce(v_lote.retirada_publica, false) then
    raise exception 'Lote com retirada_publica nunca entra em convite: abriria o link antigo de cortesia';
  end if;
  if coalesce(v_lote.price, 0) <> 0 then
    raise exception 'O lote do convite tem de ter preço zero';
  end if;
  if v_lote.total_quantity is null then
    raise exception 'O lote do convite precisa de quantidade (é a cota da lista)';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_convite_lista_evento_confere on public.convite_lista_eventos;
create trigger trg_convite_lista_evento_confere
  before insert or update on public.convite_lista_eventos
  for each row
  execute function public.convite_lista_evento_confere();

-- Cada pessoa.
create table if not exists public.convite_convidados (
  id                    uuid primary key default gen_random_uuid(),
  lista_id              uuid not null references public.convite_listas(id) on delete restrict,
  nome                  text not null,
  -- Sempre minúsculo e sem espaço. Vazio só no convidado que ainda não informou.
  email                 text,
  -- Só dígitos.
  celular               text,
  -- Link pessoal: 40 letras e números. É a chave do "um por pessoa" na lista de nomes.
  token                 text not null unique
                          default (replace(gen_random_uuid()::text, '-', '')
                                   || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  -- Código de entrada do convidado: é o QR Code do passaporte (lido a partir da etapa 3).
  -- O prefixo nunca casa com um `ticket_code`, que é um UUID.
  codigo_entrada        text not null unique
                          default ('conv-' || replace(gen_random_uuid()::text, '-', '')),
  -- Acompanhante: quem o indicou, e qual deles ele é (1º, 2º...).
  indicado_por          uuid references public.convite_convidados(id) on delete restrict,
  acompanhante_n        smallint not null default 1,
  situacao              text not null default 'convidado',
  -- Dias marcados (ids de evento), quando a lista pede.
  dias                  uuid[],
  primeiro_toque_em     timestamptz,
  ultimo_toque_em       timestamptz,
  toques                integer not null default 0,
  confirmado_em         timestamptz,
  recusado_em           timestamptz,
  cancelado_em          timestamptz,
  -- "Quero receber lembrete pelo WhatsApp" (decisão do Gabriel, 21/12). É o aceite do
  -- WhatsApp: sem ele, nenhuma mensagem sai para este celular.
  lembrete_whatsapp     boolean not null default false,
  lembrete_whatsapp_em  timestamptz,
  -- Quando o envio do convite começou. É a marca que impede o e-mail em dobro: quem
  -- envia marca aqui ANTES de mandar. O resultado de cada envio fica em `convite_envios`.
  convite_envio_em      timestamptz,
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now(),
  constraint convite_convidados_situacao check (situacao in ('convidado', 'confirmado', 'nao_vai', 'cancelado')),
  constraint convite_convidados_token_formato check (token ~ '^[a-z0-9]{40}$'),
  constraint convite_convidados_codigo_formato check (codigo_entrada ~ '^conv-[a-z0-9]{32}$'),
  constraint convite_convidados_acompanhante_n check (acompanhante_n between 1 and 5)
);

comment on table public.convite_convidados is
  'Convidado de uma lista de convite (OS-540): sem CPF, sem conta. O token é o link pessoal; o codigo_entrada é o QR Code do passaporte. Fechada: só a chave de servidor.';

create index if not exists convite_convidados_lista on public.convite_convidados (lista_id, criado_em);

-- Um acompanhante por vaga de quem indicou (o 1º, o 2º...): duas chamadas ao mesmo tempo
-- não criam dois no mesmo lugar.
create unique index if not exists convite_convidados_acompanhante
  on public.convite_convidados (indicado_por, acompanhante_n)
  where indicado_por is not null;

-- O vínculo do convidado com o ingresso de verdade. É aqui que mora o "um por pessoa".
-- `on delete cascade` de propósito: estas tabelas nunca seguram uma operação que já
-- existe em evento, pedido ou ingresso.
create table if not exists public.convite_ingressos (
  id            uuid primary key default gen_random_uuid(),
  convidado_id  uuid not null references public.convite_convidados(id) on delete restrict,
  event_id      uuid not null references public.events(id) on delete cascade,
  order_id      uuid not null references public.orders(id) on delete cascade,
  ticket_id     uuid not null unique references public.tickets(id) on delete cascade,
  -- E-mail minúsculo e sem espaço, a chave do "um por e-mail em cada evento". Vazio no
  -- acompanhante que usa o e-mail de quem o indicou (ele não esbarra na trava).
  email_norm    text,
  -- Cancelar é por estado: a linha fica, só sai das travas.
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);

comment on table public.convite_ingressos is
  'Vínculo do convidado com o pedido e o ingresso (OS-540). Os índices únicos daqui são o "um por pessoa" do convite; nada disso mora em orders ou tickets.';

-- O mesmo link nunca tem dois ingressos no mesmo dia.
create unique index if not exists convite_ingressos_um_por_convidado
  on public.convite_ingressos (convidado_id, event_id)
  where ativo;

-- O mesmo e-mail nunca tem dois ingressos no mesmo dia, mesmo vindo de listas diferentes.
create unique index if not exists convite_ingressos_email_por_evento
  on public.convite_ingressos (event_id, email_norm)
  where ativo and email_norm is not null;

create index if not exists convite_ingressos_pedido on public.convite_ingressos (order_id);

-- Cada e-mail mandado. Um reenvio é uma linha NOVA, nunca a regravação da anterior; a
-- linha só anda de situação (enviando → enviado ou falhou → entregue, aberto, devolvido).
create table if not exists public.convite_envios (
  id            uuid primary key default gen_random_uuid(),
  convidado_id  uuid not null references public.convite_convidados(id) on delete restrict,
  tipo          text not null,
  destino       text not null,
  resend_id     text,
  situacao      text not null default 'enviando',
  erro          text,
  -- Quem mandou (admin da casa). Vazio no e-mail do ingresso, que sai sozinho na confirmação.
  enviado_por   uuid,
  criado_em     timestamptz not null default now(),
  enviado_em    timestamptz,
  entregue_em   timestamptz,
  aberto_em     timestamptz,
  devolvido_em  timestamptz,
  constraint convite_envios_tipo check (tipo in ('convite', 'ingresso', 'lembrete', 'reenvio')),
  constraint convite_envios_situacao check (situacao in ('enviando', 'enviado', 'falhou', 'entregue', 'aberto', 'devolvido'))
);

comment on table public.convite_envios is
  'E-mails do convite (OS-540): um por linha, com o id do Resend e a situação. Fica FORA de order_email_notifications de propósito (o convite sai antes de existir pedido, e o vigia do e-mail lê a outra).';

create index if not exists convite_envios_convidado on public.convite_envios (convidado_id, criado_em desc);
create index if not exists convite_envios_resend on public.convite_envios (resend_id) where resend_id is not null;

-- A facial do convidado. Dado biométrico (LGPD, art. 11): a foto só entra com o aceite
-- gravado pelo servidor na mesma chamada. Fica guardada até a pessoa pedir para apagar
-- (decisão do Gabriel, 21/12): não há prazo automático, e o pedido carimba `apagada_em`.
create table if not exists public.convite_faciais (
  convidado_id      uuid primary key references public.convite_convidados(id) on delete restrict,
  -- `convidados/<id do convidado>.jpg` no cofre privado `facial-photos`. Vazio enquanto a
  -- foto não subiu e depois de apagada.
  foto_path         text,
  aceite_em         timestamptz not null,
  aceite_versao     text not null,
  aceite_ip         text,
  aceite_navegador  text,
  -- Etapa 3: a assinatura (128 números tirados da foto, nunca a imagem) e o modelo que a
  -- calculou. Na etapa 1 ficam vazios.
  modelo            text,
  assinatura        real[],
  preparada_em      timestamptz,
  falha_motivo      text,
  apagada_em        timestamptz,
  apagada_por       uuid,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  constraint convite_faciais_assinatura_128 check (assinatura is null or array_length(assinatura, 1) = 128)
);

comment on table public.convite_faciais is
  'Facial do convidado sem conta (OS-540): foto no cofre privado facial-photos/convidados/, aceite (quando, versão do texto, IP, navegador) e, na etapa 3, a assinatura. Guardada até a pessoa pedir para apagar. Só a chave de servidor lê e escreve.';

-- Todas fechadas para o navegador.
alter table public.convite_campanhas     enable row level security;
alter table public.convite_listas        enable row level security;
alter table public.convite_lista_eventos enable row level security;
alter table public.convite_convidados    enable row level security;
alter table public.convite_ingressos     enable row level security;
alter table public.convite_envios        enable row level security;
alter table public.convite_faciais       enable row level security;

revoke all on public.convite_campanhas     from public, anon, authenticated;
revoke all on public.convite_listas        from public, anon, authenticated;
revoke all on public.convite_lista_eventos from public, anon, authenticated;
revoke all on public.convite_convidados    from public, anon, authenticated;
revoke all on public.convite_ingressos     from public, anon, authenticated;
revoke all on public.convite_envios        from public, anon, authenticated;
revoke all on public.convite_faciais       from public, anon, authenticated;

grant all on public.convite_campanhas     to service_role;
grant all on public.convite_listas        to service_role;
grant all on public.convite_lista_eventos to service_role;
grant all on public.convite_convidados    to service_role;
grant all on public.convite_ingressos     to service_role;
grant all on public.convite_envios        to service_role;
grant all on public.convite_faciais       to service_role;

-- ---------------------------------------------------------------------------------------
-- 2) Funções
-- ---------------------------------------------------------------------------------------

-- Os ingressos VIVOS de um convidado, na ordem dos dias. `codigo` é o `ticket_code` cru,
-- o mesmo que a portaria lê.
--
-- Vivo = vínculo ativo, ingresso `valid` ou `used` e pedido `paid`. Se a casa ou o produtor
-- cancelar o ingresso pelo caminho normal de cortesia (o ingresso vira `cancelled`, ou o
-- pedido sai de `paid`), ele some daqui SOZINHO, sem passo manual. Convidado confirmado
-- que ficou sem nenhum ingresso vivo é tratado como cancelado por toda leitura abaixo:
-- nunca sai QR Code sem ingresso vivo.
create or replace function public._convite_ingressos(_convidado_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'evento_id', e.id,
           'titulo',    e.title,
           'data',      e.date,
           'hora',      to_char(e.time, 'HH24:MI'),
           'local',     e.venue,
           'codigo',    t.ticket_code
         ) order by e.date, e.time, e.id), '[]'::jsonb)
    from public.convite_ingressos ci
    join public.tickets t on t.id = ci.ticket_id
    join public.orders  o on o.id = ci.order_id
    join public.events  e on e.id = ci.event_id
   where ci.convidado_id = _convidado_id
     and ci.ativo
     and t.status in ('valid', 'used')
     and o.status = 'paid';
$$;

-- O texto que vai dentro do QR Code. Um dia só: o `ticket_code` do ingresso, que o totem,
-- a maquininha e a catraca já leem hoje. Passaporte (mais de um dia): o código de entrada
-- do convidado, lido a partir da etapa 3.
create or replace function public._convite_qr(_codigo_entrada text, _ingressos jsonb)
returns text
language sql
immutable
as $$
  select case when jsonb_array_length(coalesce(_ingressos, '[]'::jsonb)) = 1
              then _ingressos -> 0 ->> 'codigo'
              else _codigo_entrada end;
$$;

-- O que a página `/convite/<token>` mostra. Com `_tocar`, grava o toque no link (a página
-- só chama a edge quando roda de verdade: o robô do provedor de e-mail, que só baixa o
-- endereço, não conta). `_interno` é para a edge e nunca vai para a tela.
create or replace function public.convite_ver(_token text, _tocar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c         public.convite_convidados%rowtype;
  v_l         public.convite_listas%rowtype;
  v_camp      public.convite_campanhas%rowtype;
  v_eventos   jsonb;
  v_ingressos jsonb := '[]'::jsonb;
  v_facial    boolean;
  v_situacao  text;
  v_saida     jsonb;
begin
  if coalesce(_token, '') = '' then
    return jsonb_build_object('ok', false, 'code', 'link_invalido');
  end if;

  if _tocar then
    update public.convite_convidados
       set toques            = toques + 1,
           primeiro_toque_em = coalesce(primeiro_toque_em, now()),
           ultimo_toque_em   = now()
     where token = _token
       and situacao <> 'cancelado'
    returning * into v_c;
  else
    select * into v_c from public.convite_convidados where token = _token;
  end if;

  if v_c.id is null or v_c.situacao = 'cancelado' then
    return jsonb_build_object('ok', false, 'code', 'link_invalido');
  end if;

  select * into v_l    from public.convite_listas    where id = v_c.lista_id;
  select * into v_camp from public.convite_campanhas where id = v_l.campanha_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id',     e.id,
           'titulo', e.title,
           'data',   e.date,
           'hora',   to_char(e.time, 'HH24:MI'),
           'local',  e.venue
         ) order by e.date, e.time, e.id), '[]'::jsonb)
    into v_eventos
    from public.convite_lista_eventos le
    join public.events e on e.id = le.event_id
   where le.lista_id = v_l.id;

  select exists (
    select 1 from public.convite_faciais f
     where f.convidado_id = v_c.id and f.foto_path is not null and f.apagada_em is null
  ) into v_facial;

  -- A situação que a tela vê. Confirmado SEM nenhum ingresso vivo (o ingresso foi
  -- cancelado) aparece como `cancelado`, e nada de QR Code nem de código de entrada.
  -- É conta feita na leitura: se o cancelamento for desfeito, volta a `confirmado` sozinho.
  v_situacao := v_c.situacao;
  if v_c.situacao = 'confirmado' then
    v_ingressos := public._convite_ingressos(v_c.id);
    if jsonb_array_length(v_ingressos) = 0 then
      v_situacao := 'cancelado';
    end if;
  end if;

  v_saida := jsonb_build_object(
    'ok', true,
    'aberto', (v_l.ativa and v_camp.ativa),
    'campanha', jsonb_build_object(
      'nome',         v_camp.nome,
      'arte_url',     v_camp.arte_url,
      'logo_url',     v_camp.logo_url,
      'cor_primaria', v_camp.cor_primaria,
      'cor_fundo',    v_camp.cor_fundo,
      'cor_apoio',    v_camp.cor_apoio,
      'patrocinador', v_camp.patrocinador,
      'local',        v_camp.local
    ),
    'lista', jsonb_build_object(
      'tipo',          v_l.tipo,
      'marca_dias',    v_l.marca_dias,
      'acompanhantes', v_l.acompanhantes
    ),
    'convidado', jsonb_build_object(
      'nome',     v_c.nome,
      'email',    v_c.email,
      'celular',  v_c.celular,
      'situacao', v_situacao
    ),
    'eventos', v_eventos,
    'facial', jsonb_build_object('cadastrada', v_facial),
    'ingressos', '[]'::jsonb,
    '_interno', jsonb_build_object(
      'convidado_id',   v_c.id,
      'lista_id',       v_l.id,
      'campanha_id',    v_camp.id,
      'token',          v_c.token,
      'textos',         v_camp.textos,
      'remetente_nome', v_camp.remetente_nome,
      'responder_para', v_camp.responder_para
    )
  );

  -- O ingresso e o código de entrada só aparecem para quem tem o token, já confirmou E
  -- tem ingresso vivo.
  if v_situacao = 'confirmado' then
    v_saida := v_saida || jsonb_build_object(
      'codigo_entrada', v_c.codigo_entrada,
      'qr',             public._convite_qr(v_c.codigo_entrada, v_ingressos),
      'ingressos',      v_ingressos
    );
  end if;

  return v_saida;
end;
$$;

-- A confirmação: tudo numa transação só. Chamada só pela edge `convite`.
--
--   1. trava a linha do convidado (a segunda chamada do mesmo link espera a primeira);
--   2. já confirmado: devolve o que existe (`repetido`), sem emitir de novo;
--   3. para cada evento da lista (ou cada dia marcado): reserva a vaga no lote escondido,
--      cria o pedido de cortesia pendente com prazo de 10 minutos, cria o ingresso,
--      promove pela `apply_order_approved` (que zera o prazo) e grava o vínculo;
--   4. marca o convidado como confirmado e abre a linha do e-mail do ingresso.
--
-- Qualquer erro no passo 3 ou 4 desfaz tudo, inclusive a reserva: não sobra pedido
-- pendente nem vaga presa. Os erros de regra voltam como `{ok:false, code}`; erro nosso
-- levanta exceção (a edge responde `erro`).
create or replace function public.convite_confirmar(
  _token             text,
  _nome              text,
  _email             text,
  _celular           text,
  _dias              uuid[]  default null,
  _lembrete_whatsapp boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_system_actor constant uuid := '95628c4a-8040-44ed-83c5-d6a5b8793926';
  v_c           public.convite_convidados%rowtype;
  v_l           public.convite_listas%rowtype;
  v_camp        public.convite_campanhas%rowtype;
  v_nome        text := nullif(regexp_replace(btrim(coalesce(_nome, '')), '\s+', ' ', 'g'), '');
  v_email       text := nullif(lower(btrim(coalesce(_email, ''))), '');
  v_celular     text := nullif(regexp_replace(coalesce(_celular, ''), '\D', '', 'g'), '');
  v_email_chave text;
  v_hoje        date := (now() at time zone 'America/Sao_Paulo')::date;
  v_le          record;
  v_pedido      uuid;
  v_ingresso    uuid;
  v_promocao    jsonb;
  v_pedidos     uuid[] := '{}';
  v_envio       uuid;
  v_restricao   text;
  v_ingressos   jsonb;
begin
  if coalesce(_token, '') = '' then
    return jsonb_build_object('ok', false, 'code', 'link_invalido');
  end if;

  select * into v_c
    from public.convite_convidados
   where token = _token
     for update;
  if not found or v_c.situacao = 'cancelado' then
    return jsonb_build_object('ok', false, 'code', 'link_invalido');
  end if;

  -- Já confirmou: o mesmo resultado, nunca um segundo ingresso.
  if v_c.situacao = 'confirmado' then
    v_ingressos := public._convite_ingressos(v_c.id);
    -- Confirmou e o ingresso foi cancelado depois: o link não emite outro sozinho (quem
    -- cancelou foi a casa ou o produtor). Para convidar de novo, a casa cria outra linha.
    if jsonb_array_length(v_ingressos) = 0 then
      return jsonb_build_object('ok', false, 'code', 'link_invalido');
    end if;
    return jsonb_build_object(
      'ok', true, 'repetido', true, 'situacao', 'confirmado',
      'convidado_id', v_c.id,
      'codigo_entrada', v_c.codigo_entrada,
      'qr', public._convite_qr(v_c.codigo_entrada, v_ingressos),
      'ingressos', v_ingressos
    );
  end if;

  select * into v_l    from public.convite_listas    where id = v_c.lista_id;
  select * into v_camp from public.convite_campanhas where id = v_l.campanha_id;
  if not v_l.ativa or not v_camp.ativa then
    return jsonb_build_object('ok', false, 'code', 'convite_encerrado');
  end if;

  -- A edge já confere com mais detalhe; aqui é a última trava.
  if v_nome is null or length(v_nome) < 3 or length(v_nome) > 120 then
    return jsonb_build_object('ok', false, 'code', 'dados_invalidos', 'campo', 'nome');
  end if;
  if v_email is null or length(v_email) > 200 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
    return jsonb_build_object('ok', false, 'code', 'dados_invalidos', 'campo', 'email');
  end if;
  if v_celular is null or length(v_celular) not between 10 and 13 then
    return jsonb_build_object('ok', false, 'code', 'dados_invalidos', 'campo', 'celular');
  end if;
  if v_l.marca_dias and coalesce(array_length(_dias, 1), 0) = 0 then
    return jsonb_build_object('ok', false, 'code', 'sem_dia');
  end if;

  -- O acompanhante que usa o e-mail de quem o indicou fica sem e-mail-chave.
  v_email_chave := v_email;
  if v_c.indicado_por is not null and exists (
    select 1 from public.convite_convidados p
     where p.id = v_c.indicado_por and lower(coalesce(p.email, '')) = v_email
  ) then
    v_email_chave := null;
  end if;

  -- Vínculo cujo ingresso já morreu (cancelado) não segura o e-mail de ninguém: sai das
  -- travas aqui, sozinho, antes de emitir. Sem isto, a pessoa que teve o ingresso cancelado
  -- e foi convidada de novo esbarraria no próprio e-mail.
  if v_email_chave is not null then
    update public.convite_ingressos ci
       set ativo = false
     where ci.ativo
       and ci.email_norm = v_email_chave
       and ci.event_id in (select le.event_id from public.convite_lista_eventos le where le.lista_id = v_l.id)
       and not exists (
             select 1
               from public.tickets t
               join public.orders  o on o.id = t.order_id
              where t.id = ci.ticket_id
                and t.status in ('valid', 'used')
                and o.status = 'paid'
           );
  end if;

  begin
    for v_le in
      select le.event_id, le.lot_id, e.date as data_do_evento, e.status as situacao_do_evento,
             lt.event_id as evento_do_lote, lt.price, lt.escondido, lt.retirada_publica, lt.total_quantity
        from public.convite_lista_eventos le
        join public.events     e  on e.id  = le.event_id
        join public.event_lots lt on lt.id = le.lot_id
       where le.lista_id = v_l.id
         and (not v_l.marca_dias or le.event_id = any (_dias))
       -- Sempre na mesma ordem: duas confirmações de passaporte ao mesmo tempo travam os
       -- lotes na mesma sequência e não se abraçam.
       order by e.date, e.time, le.event_id
    loop
      -- Dia que já passou ou evento fora do ar não emite ingresso.
      if v_le.data_do_evento < v_hoje or v_le.situacao_do_evento <> 'published' then
        continue;
      end if;

      -- O lote mudou depois de ligado à lista? Não emite: é erro nosso, não do convidado.
      if v_le.evento_do_lote <> v_le.event_id
         or not coalesce(v_le.escondido, false)
         or coalesce(v_le.retirada_publica, false)
         or coalesce(v_le.price, 0) <> 0
         or v_le.total_quantity is null then
        raise exception 'convite_lote_fora_do_padrao: lista % evento %', v_l.id, v_le.event_id;
      end if;

      if not coalesce(public.reserve_lot_quantity(v_le.lot_id, 1), false) then
        raise exception 'convite_esgotado' using errcode = 'CV001';
      end if;

      insert into public.orders (
        event_id, user_id, customer_name, customer_email, customer_phone, customer_cpf,
        total_amount, service_fee_amount, discount_amount,
        payment_method, status, sale_origin, retirada_por_link,
        manual_payment_note, manual_fee_applied, expires_at
      ) values (
        v_le.event_id, null, v_nome, v_email, v_celular, null,
        0, 0, 0,
        'courtesy', 'pending', 'courtesy', false,
        left('Convite: ' || v_camp.nome || ' · ' || v_l.nome, 240), false,
        -- De cinto: o varredor de pendentes só pega quem tem prazo, e a promoção zera.
        now() + interval '10 minutes'
      )
      returning id into v_pedido;

      insert into public.tickets (
        order_id, event_id, lot_id, holder_name, holder_email, holder_phone, user_id, status
      ) values (
        v_pedido, v_le.event_id, v_le.lot_id, v_nome, v_email, v_celular, null, 'pending'
      )
      returning id into v_ingresso;

      v_promocao := public.apply_order_approved(v_pedido, null);
      -- A função não levanta quando recusa: devolve `mismatch`. Sem olhar isso, o QR de
      -- um ingresso ainda pendente iria para a tela.
      if coalesce((v_promocao ->> 'mismatch')::boolean, true)
         or not coalesce((v_promocao ->> 'first_transition')::boolean, false) then
        raise exception 'convite_promocao_recusada: %', v_promocao;
      end if;

      insert into public.convite_ingressos (convidado_id, event_id, order_id, ticket_id, email_norm)
      values (v_c.id, v_le.event_id, v_pedido, v_ingresso, v_email_chave);

      v_pedidos := v_pedidos || v_pedido;
    end loop;

    if coalesce(array_length(v_pedidos, 1), 0) = 0 then
      raise exception 'convite_sem_evento' using errcode = 'CV002';
    end if;

    update public.convite_convidados
       set nome                 = v_nome,
           email                = v_email,
           celular              = v_celular,
           situacao             = 'confirmado',
           confirmado_em        = now(),
           recusado_em          = null,
           dias                 = case when v_l.marca_dias then _dias else null end,
           lembrete_whatsapp    = coalesce(_lembrete_whatsapp, false),
           lembrete_whatsapp_em = case when coalesce(_lembrete_whatsapp, false) then now() else null end,
           atualizado_em        = now()
     where id = v_c.id;

    -- A linha do e-mail do ingresso nasce aqui dentro: só a chamada que emitiu manda.
    insert into public.convite_envios (convidado_id, tipo, destino, situacao)
    values (v_c.id, 'ingresso', v_email, 'enviando')
    returning id into v_envio;

    -- Sem nome, e-mail nem celular no log de auditoria.
    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (v_system_actor, 'convite_confirmado', 'convite_convidado', v_c.id,
            jsonb_build_object('lista_id', v_l.id, 'campanha_id', v_camp.id,
                               'pedidos', to_jsonb(v_pedidos),
                               'lembrete_whatsapp', coalesce(_lembrete_whatsapp, false)));
  exception
    when sqlstate 'CV001' then
      return jsonb_build_object('ok', false, 'code', 'esgotado');
    when sqlstate 'CV002' then
      return jsonb_build_object('ok', false, 'code',
                                case when v_l.marca_dias then 'sem_dia' else 'convite_encerrado' end);
    when unique_violation then
      get stacked diagnostics v_restricao = constraint_name;
      -- Este e-mail já tem ingresso neste dia por outro link. Nunca mostra o QR de lá.
      if v_restricao = 'convite_ingressos_email_por_evento' then
        return jsonb_build_object('ok', false, 'code', 'dados_invalidos',
                                  'campo', 'email', 'motivo', 'email_ja_confirmado');
      end if;
      raise;
  end;

  v_ingressos := public._convite_ingressos(v_c.id);
  return jsonb_build_object(
    'ok', true, 'repetido', false, 'situacao', 'confirmado',
    'convidado_id', v_c.id,
    'envio_id', v_envio,
    'codigo_entrada', v_c.codigo_entrada,
    'qr', public._convite_qr(v_c.codigo_entrada, v_ingressos),
    'ingressos', v_ingressos
  );
end;
$$;

-- "Não vou poder ir". Só para quem ainda não confirmou: na etapa 1 não mexe em pedido.
create or replace function public.convite_recusar(_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.convite_convidados%rowtype;
begin
  if coalesce(_token, '') = '' then
    return jsonb_build_object('ok', false, 'code', 'link_invalido');
  end if;
  select * into v_c from public.convite_convidados where token = _token for update;
  if not found or v_c.situacao = 'cancelado' then
    return jsonb_build_object('ok', false, 'code', 'link_invalido');
  end if;
  if v_c.situacao = 'confirmado' then
    -- Confirmou e o ingresso foi cancelado depois: o link está cancelado.
    if jsonb_array_length(public._convite_ingressos(v_c.id)) = 0 then
      return jsonb_build_object('ok', false, 'code', 'link_invalido');
    end if;
    return jsonb_build_object('ok', false, 'code', 'ja_confirmado', 'situacao', 'confirmado');
  end if;
  if v_c.situacao <> 'nao_vai' then
    update public.convite_convidados
       set situacao = 'nao_vai', recusado_em = now(), atualizado_em = now()
     where id = v_c.id;
  end if;
  return jsonb_build_object('ok', true, 'situacao', 'nao_vai');
end;
$$;

-- Envio do convite, um por chamada: pega o próximo convidado da lista que ainda não
-- recebeu, MARCA antes de mandar (`convite_envio_em`) e abre a linha em `convite_envios`.
-- A marca fica na linha do convidado de propósito: com `for update skip locked`, a
-- segunda chamada relê a linha depois da trava e não pega o mesmo convidado.
-- `_ids` restringe a alguns convidados (o teste manda primeiro para a equipe).
create or replace function public.convite_proximo_envio(
  _lista_id uuid,
  _ids      uuid[] default null,
  _por      uuid   default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_l      public.convite_listas%rowtype;
  v_ativa  boolean;
  v_c      public.convite_convidados%rowtype;
  v_envio  uuid;
  v_faltam integer;
begin
  select * into v_l from public.convite_listas where id = _lista_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'lista_invalida');
  end if;
  select ativa into v_ativa from public.convite_campanhas where id = v_l.campanha_id;
  if not v_l.ativa or not coalesce(v_ativa, false) then
    return jsonb_build_object('ok', false, 'code', 'convite_encerrado');
  end if;

  update public.convite_convidados c
     set convite_envio_em = now(), atualizado_em = now()
   where c.id = (
           select c2.id
             from public.convite_convidados c2
            where c2.lista_id = _lista_id
              and c2.situacao = 'convidado'
              and c2.convite_envio_em is null
              and coalesce(c2.email, '') <> ''
              and (_ids is null or c2.id = any (_ids))
            order by c2.criado_em, c2.id
            limit 1
              for update skip locked
         )
     and c.convite_envio_em is null
  returning c.* into v_c;

  if v_c.id is not null then
    insert into public.convite_envios (convidado_id, tipo, destino, situacao, enviado_por)
    values (v_c.id, 'convite', v_c.email, 'enviando', _por)
    returning id into v_envio;
  end if;

  select count(*)::int into v_faltam
    from public.convite_convidados c3
   where c3.lista_id = _lista_id
     and c3.situacao = 'convidado'
     and c3.convite_envio_em is null
     and coalesce(c3.email, '') <> ''
     and (_ids is null or c3.id = any (_ids));

  return jsonb_build_object(
    'ok', true,
    'faltam', v_faltam,
    'envio_id', v_envio,
    'convidado', case when v_c.id is null then null else jsonb_build_object(
      'id', v_c.id, 'nome', v_c.nome, 'email', v_c.email, 'token', v_c.token
    ) end
  );
end;
$$;

-- Reenvio para UM convidado: linha nova em `convite_envios`, no máximo um e-mail a cada
-- 10 minutos por convidado (a mesma régua da `ingresso-convidado`). Quem já confirmou
-- recebe de novo o ingresso; quem não confirmou, o convite. A edge escolhe pelo `situacao`.
create or replace function public.convite_reservar_reenvio(_convidado_id uuid, _por uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c     public.convite_convidados%rowtype;
  v_envio uuid;
begin
  select * into v_c from public.convite_convidados where id = _convidado_id for update;
  if not found or v_c.situacao = 'cancelado' then
    return jsonb_build_object('ok', false, 'code', 'convidado_invalido');
  end if;
  if coalesce(v_c.email, '') = '' then
    return jsonb_build_object('ok', false, 'code', 'sem_email');
  end if;
  if exists (
    select 1 from public.convite_envios e
     where e.convidado_id = v_c.id and e.criado_em > now() - interval '10 minutes'
  ) then
    return jsonb_build_object('ok', false, 'code', 'reenvio_cedo');
  end if;

  insert into public.convite_envios (convidado_id, tipo, destino, situacao, enviado_por)
  values (v_c.id, 'reenvio', v_c.email, 'enviando', _por)
  returning id into v_envio;

  update public.convite_convidados
     set convite_envio_em = coalesce(convite_envio_em, now()), atualizado_em = now()
   where id = v_c.id;

  return jsonb_build_object(
    'ok', true,
    'envio_id', v_envio,
    'convidado', jsonb_build_object(
      'id', v_c.id, 'nome', v_c.nome, 'email', v_c.email, 'token', v_c.token, 'situacao', v_c.situacao
    )
  );
end;
$$;

-- Só a chave de servidor chama (as edges `convite` e `convite-admin`).
revoke all on function public._convite_ingressos(uuid)                                   from public, anon, authenticated;
revoke all on function public._convite_qr(text, jsonb)                                   from public, anon, authenticated;
revoke all on function public.convite_lista_evento_confere()                             from public, anon, authenticated;
revoke all on function public.convite_ver(text, boolean)                                 from public, anon, authenticated;
revoke all on function public.convite_confirmar(text, text, text, text, uuid[], boolean) from public, anon, authenticated;
revoke all on function public.convite_recusar(text)                                      from public, anon, authenticated;
revoke all on function public.convite_proximo_envio(uuid, uuid[], uuid)                  from public, anon, authenticated;
revoke all on function public.convite_reservar_reenvio(uuid, uuid)                       from public, anon, authenticated;

grant execute on function public._convite_ingressos(uuid)                                   to service_role;
grant execute on function public._convite_qr(text, jsonb)                                   to service_role;
grant execute on function public.convite_ver(text, boolean)                                 to service_role;
grant execute on function public.convite_confirmar(text, text, text, text, uuid[], boolean) to service_role;
grant execute on function public.convite_recusar(text)                                      to service_role;
grant execute on function public.convite_proximo_envio(uuid, uuid[], uuid)                  to service_role;
grant execute on function public.convite_reservar_reenvio(uuid, uuid)                       to service_role;
