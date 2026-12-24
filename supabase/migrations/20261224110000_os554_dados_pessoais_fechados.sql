-- Dados pessoais fechados (OS-554, 24/12/2026). Achados S3, S6, S8, S21 e S25 do check-up de 22/12.
--
--   1) `lookup_customer_by_cpf`: o produtor só vê aberto o dado de quem já comprou DELE.
--      De quem é cliente da casa e nunca comprou dele volta só a máscara. 30 consultas por
--      hora por conta, e cada consulta fica em `audit_logs`.
--   2) `cancel_manual_order`: só a chave do servidor executa (a tela já chama pela edge
--      `producer-cancel-manual-sale`). O corpo da função não muda.
--   3) Lista de convidados: cai a regra que deixava qualquer pessoa gravar direto na tabela.
--      A página pública grava pela edge `public-guest-list-signup`, com a chave do servidor.
--   4) `lgpd_retention_sweep`: a limpeza das 00h15 falhava todo dia desde 25/11 (convidado
--      citado no registro de check-in não pode ser apagado) e, mesmo quando rodava, nunca
--      tirou nome de ingresso nenhum. Agora cada parte roda separada, o convidado fica sem
--      nome em vez de ser apagado, e os códigos de acesso com mais de 30 dias saem.
--   5) `vigiar_limpeza_lgpd`: às 9h avisa a casa no WhatsApp se a limpeza não rodou inteira.
--   6) `conferir_codigo_de_acesso`: confere o código de login, cadastro, senha, e-mail e PIN, e conta
--      os códigos ERRADOS de cada endereço de internet (decisão do Gabriel, 24/12). As edges novas
--      dependem dela: esta migration entra ANTES do deploy.
--
-- Pedido nunca é apagado, e nenhum dado de transação é tocado (valor, status, NSU,
-- autorização, bandeira, número do provedor).
-- Voltar atrás: `_docs/os554/voltar-atras.sql` (raiz do workspace).

-- 1) Consulta por CPF da venda manual e da cortesia -----------------------------------------
-- As duas colunas novas mudam o formato da resposta, e o Postgres exige recriar a função.
-- A tela velha lê só as quatro primeiras: para quem é de fora elas voltam vazias, então
-- nenhuma máscara cai dentro de um campo do formulário.
drop function if exists public.lookup_customer_by_cpf(uuid, text);

create function public.lookup_customer_by_cpf(_event_id uuid, _cpf text)
returns table(name text, email text, whatsapp text, source text,
              nome_mascarado text, email_mascarado text)
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  _conta   uuid := auth.uid();
  _norm    text := regexp_replace(coalesce(_cpf, ''), '\D', '', 'g');
  _limite  record;
  _pedido  record;
  _alheio  record;
begin
  if _conta is null or not exists (
    select 1 from public.events e where e.id = _event_id and e.producer_id = _conta
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if length(_norm) <> 11 then return; end if;

  -- Passou do limite: volta vazio, sem erro. A venda segue, com o dado digitado à mão.
  -- Erro aqui desfaria o registro e a própria contagem.
  select * into _limite from public.check_rate_limit('consulta_cpf:conta:' || _conta, 30, 3600, 900);
  if not coalesce(_limite.allowed, false) then
    -- Registra só a consulta que fechou a porta, e não cada insistência depois dela.
    if exists (select 1 from public.auth_rate_limits l
                where l.bucket_key = 'consulta_cpf:conta:' || _conta and l.blocked_until = now() + interval '900 seconds') then
      insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
      values (_conta, 'consulta_cpf_venda_manual', 'event', _event_id,
              jsonb_build_object('evento', _event_id, 'resultado', 'limite'));
    end if;
    return;
  end if;

  -- Já comprou deste produtor (pedido pago ou cortesia): devolve o que está no PEDIDO DELE,
  -- nunca o cadastro. Senão bastava gerar uma cortesia para um CPF qualquer e consultar em
  -- seguida para receber o e-mail e o celular verdadeiros da pessoa.
  select o.id, o.customer_name, o.customer_email, o.customer_phone into _pedido
    from public.orders o
    join public.events e on e.id = o.event_id
   where e.producer_id = _conta
     and o.status = 'paid'
     and (o.customer_cpf = _norm
          or o.user_id in (select p.id from public.profiles p where p.cpf = _norm))
     and o.review_reason->>'flavor' is distinct from 'c_conferencia'  -- pedido que só a casa vê
   order by o.created_at desc
   limit 1;

  if _pedido.id is not null then
    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (_conta, 'consulta_cpf_venda_manual', 'order', _pedido.id,
            jsonb_build_object('evento', _event_id, 'resultado', 'cliente', 'cpf_final', right(_norm, 3)));
    return query select _pedido.customer_name,
                        case when _pedido.customer_email ~* '@sem-email\.festpag\.digital$' then null else _pedido.customer_email end,
                        _pedido.customer_phone, 'order'::text, null::text, null::text;
    return;
  end if;

  -- Nunca comprou dele: existe na casa, mas volta só a máscara.
  select x.* into _alheio from (
    select 'profile'::text as tipo, p.id, p.nome_completo as nome, p.email, 1 as ordem, p.created_at
      from public.profiles p where p.cpf = _norm
    union all
    select 'order', o.id, o.customer_name, o.customer_email, 2, o.created_at
      from public.orders o where o.customer_cpf = _norm and o.status = 'paid'
  ) x order by x.ordem, x.created_at desc limit 1;

  -- O alvo do registro é a conta (ou o pedido) da pessoa consultada: é o que diz, num
  -- incidente, quem foi visto por quem. O CPF inteiro não vai para o registro.
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
  values (_conta, 'consulta_cpf_venda_manual', coalesce(_alheio.tipo, 'event'), coalesce(_alheio.id, _event_id),
          jsonb_build_object('evento', _event_id, 'cpf_final', right(_norm, 3),
                             'resultado', case when _alheio.id is null then 'nao_achou' else 'mascarado' end));
  if _alheio.id is null then return; end if;

  return query select null::text, null::text, null::text, 'mascarado'::text,
    -- "Maria da Silva" vira "M*** S***"
    (select string_agg(upper(left(w.p, 1)) || '***', ' ' order by w.n)
       from (select s.p, s.n, count(*) over () as total
               from regexp_split_to_table(btrim(_alheio.nome), '\s+') with ordinality s(p, n)) w
      where w.p <> '' and (w.n = 1 or w.n = w.total)),
    -- "maria@gmail.com" vira "m***@g***"
    case when _alheio.email like '%_@_%' and _alheio.email !~* '@sem-email\.festpag\.digital$'
         then left(_alheio.email, 1) || '***@' || left(split_part(_alheio.email, '@', 2), 1) || '***' end;
end;
$$;

-- `from public` sozinho não basta: o Supabase dá EXECUTE a anon e authenticated em toda função nova.
revoke all on function public.lookup_customer_by_cpf(uuid, text) from public, anon;
grant execute on function public.lookup_customer_by_cpf(uuid, text) to authenticated;

-- 2) Cancelar venda manual: só pela edge ----------------------------------------------------
revoke all on function public.cancel_manual_order(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_manual_order(uuid, uuid, text) to service_role;

-- 3) Lista de convidados: nada entra direto na tabela ---------------------------------------
drop policy if exists "Sistema pode inserir entradas publicamente" on public.guest_list_entries;

-- 4) A limpeza diária -----------------------------------------------------------------------
-- Uma linha por rodada: quanto cada parte limpou e o que falhou. É o que o vigia lê.
create table public.lgpd_limpezas (
  id               bigint generated always as identity primary key,
  tipo             text not null default 'rodada' check (tipo in ('inicio', 'rodada', 'nao_rodou', 'teste')),
  rodou_em         timestamptz not null default now(),
  contagens        jsonb not null default '{}'::jsonb,
  erros            jsonb not null default '{}'::jsonb,
  aviso_enviado_em timestamptz,
  aviso_tentativas integer not null default 0,
  aviso_pedido_id  bigint,
  aviso_erro       text
);
alter table public.lgpd_limpezas enable row level security;
revoke all on table public.lgpd_limpezas from public, anon, authenticated;
grant select on table public.lgpd_limpezas to service_role;
comment on table public.lgpd_limpezas is
  'Rodadas da limpeza da LGPD (lgpd_retention_sweep) e os avisos de falha (vigiar_limpeza_lgpd). Sem dado pessoal: só contagens. Fechada para o navegador.';

-- Conta como "rodou" nas primeiras 26 horas: o vigia não grita antes da primeira noite.
insert into public.lgpd_limpezas (tipo) values ('inicio');

drop function if exists public.lgpd_retention_sweep();

-- Cada parte num bloco próprio: uma que falhe não desfaz as outras, e o erro fica escrito.
create function public.lgpd_retention_sweep()
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  _c jsonb := '{}'::jsonb;
  _e jsonb := '{}'::jsonb;
  _n integer;
begin
  -- Contatos comerciais: 12 meses após a coleta.
  begin
    delete from public.landing_leads where created_at < now() - interval '12 months';
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('contatos_comerciais', _n);
  exception when others then
    _e := _e || jsonb_build_object('contatos_comerciais', sqlstate || ' ' || left(sqlerrm, 200));
  end;

  -- Pedidos não pagos, 6 meses após a última mudança: some a pessoa, fica o pedido.
  -- Fora: pedido em análise da casa, com reembolso em aberto, com ingresso ainda válido ou de
  -- evento que ainda não passou.
  begin
    update public.orders o
       set customer_name  = '[retido-lgpd]',
           customer_email = 'retido+' || o.id || '@festpag.invalid',
           customer_phone = null,
           customer_cpf   = null,
           user_id        = null
     where o.status in ('expired', 'cancelled', 'failed')
       and o.updated_at < now() - interval '6 months'
       and o.customer_name <> '[retido-lgpd]'
       and o.review_status is null
       and not exists (select 1 from public.tickets t where t.order_id = o.id and t.status = 'valid')
       and not exists (select 1 from public.reembolsos r where r.order_id = o.id and r.status in ('solicitado', 'aprovado'))
       and not exists (select 1 from public.events e where e.id = o.event_id and greatest(e.date, e.end_date) >= current_date);
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('pedidos', _n);

    -- Os ingressos seguem o pedido já sem nome, e não a data dele: limpar o pedido muda o
    -- `updated_at` para agora, e a regra antiga (pela data) nunca achava ingresso nenhum.
    update public.tickets t
       set holder_name  = '[retido-lgpd]',
           holder_email = null,
           holder_phone = null,
           holder_cpf   = null,
           user_id      = null
      from public.orders o
     where o.id = t.order_id
       and o.customer_name = '[retido-lgpd]'
       and t.holder_name <> '[retido-lgpd]'
       and t.status <> 'valid';
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('ingressos', _n);

    -- O e-mail do mesmo comprador, copiado no registro de envio da confirmação.
    update public.order_email_notifications n
       set recipient_email = null
      from public.orders o
     where o.id = n.order_id
       and o.customer_name = '[retido-lgpd]'
       and n.recipient_email is not null;
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('emails_de_confirmacao', _n);
  exception when others then
    _e := _e || jsonb_build_object('pedidos', sqlstate || ' ' || left(sqlerrm, 200));
    _c := _c - 'pedidos' - 'ingressos' - 'emails_de_confirmacao';
  end;

  -- Convidados de lista: 6 meses depois de entrar na lista, com o evento já passado. Só o
  -- nome sai; a linha fica, porque o registro de check-in aponta para ela. O pedaço do id é
  -- por causa do índice que não deixa repetir nome na mesma lista pública.
  begin
    update public.guest_list_entries g
       set name = '[retido-lgpd] ' || left(g.id::text, 8)
      from public.guest_lists l
      join public.events e on e.id = l.event_id
     where l.id = g.guest_list_id
       and g.created_at < now() - interval '6 months'
       and greatest(e.date, e.end_date) < current_date
       and g.name not like '[retido-lgpd]%';
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('convidados', _n);
  exception when others then
    _e := _e || jsonb_build_object('convidados', sqlstate || ' ' || left(sqlerrm, 200));
  end;

  -- Códigos de acesso (login, cadastro, senha): valem 10 minutos, saem com 30 dias. O vigia
  -- do e-mail (`envio_de_email_saude`) olha no máximo 70 minutos para trás.
  begin
    delete from public.auth_codigos where criado_em < now() - interval '30 days';
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('codigos', _n);
    -- Os dois modelos antigos do mesmo código, que guardam e-mail, nome e CPF.
    delete from public.email_verification_codes where created_at < now() - interval '30 days';
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('codigos_cadastro_antigo', _n);
    delete from public.password_reset_codes where created_at < now() - interval '30 days';
    get diagnostics _n = row_count;
    _c := _c || jsonb_build_object('codigos_senha_antigo', _n);
  exception when others then
    _e := _e || jsonb_build_object('codigos', sqlstate || ' ' || left(sqlerrm, 200));
    _c := _c - 'codigos' - 'codigos_cadastro_antigo' - 'codigos_senha_antigo';
  end;

  insert into public.lgpd_limpezas (contagens, erros) values (_c, _e);
  return jsonb_build_object('contagens', _c, 'erros', _e);
end;
$$;
revoke all on function public.lgpd_retention_sweep() from public, anon, authenticated;
grant execute on function public.lgpd_retention_sweep() to service_role;

-- 5) O vigia da limpeza ---------------------------------------------------------------------
-- Mesmo caminho dos outros vigias do banco (WhatsApp da casa, credenciais no Vault). Roda
-- quatro vezes entre 9h00 e 9h30: a primeira avisa, as outras conferem se a mensagem saiu e
-- repetem se não saiu. `_teste` manda uma mensagem de teste.
create function public.vigiar_limpeza_lgpd(_teste boolean default false)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  _a        public.lgpd_limpezas%rowtype;
  _r        record;
  _evo      jsonb;
  _para     text;
  _texto    text;
  _mandados integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('vigia-limpeza-lgpd')) then
    return jsonb_build_object('acao', 'outra_rodada_em_andamento');
  end if;

  if _teste then
    insert into public.lgpd_limpezas (tipo, erros) values ('teste', '{"teste": "aviso de teste"}');
  elsif not exists (select 1 from public.lgpd_limpezas
                     where tipo in ('inicio', 'rodada') and rodou_em > now() - interval '26 hours')
    and not exists (select 1 from public.lgpd_limpezas
                     where tipo = 'nao_rodou' and rodou_em > now() - interval '20 hours') then
    insert into public.lgpd_limpezas (tipo, erros) values ('nao_rodou', '{"robo": "sem rodada nas últimas 26 horas"}');
  end if;

  for _a in
    select * from public.lgpd_limpezas
     where erros <> '{}'::jsonb and aviso_enviado_em is null and rodou_em > now() - interval '24 hours'
     order by id
  loop
    if _a.aviso_pedido_id is not null then
      select h.status_code, h.error_msg into _r from net._http_response h where h.id = _a.aviso_pedido_id;
      if not found then continue; end if;  -- ainda sem resposta
      if _r.status_code between 200 and 299 then
        update public.lgpd_limpezas set aviso_enviado_em = now(), aviso_pedido_id = null, aviso_erro = null where id = _a.id;
        continue;
      end if;
      update public.lgpd_limpezas
         set aviso_pedido_id = null, aviso_erro = coalesce('Evolution ' || _r.status_code, 'sem resposta')
       where id = _a.id;
    end if;
    if _a.aviso_tentativas >= 3 then continue; end if;

    if _evo is null then
      select public.json_ou_nulo(decrypted_secret) into _evo from vault.decrypted_secrets where name = 'evolution' limit 1;
      select regexp_replace(split_part(decrypted_secret, ',', 1), '\D', '', 'g') into _para
        from vault.decrypted_secrets where name = 'AVISO_REPASSE_WHATSAPP' limit 1;
      if length(_para) in (10, 11) then _para := '55' || _para; end if;
    end if;
    if coalesce(_evo ->> 'base_url', '') = '' or coalesce(_para, '') = '' then
      update public.lgpd_limpezas
         set aviso_tentativas = aviso_tentativas + 1, aviso_erro = 'sem configuração do WhatsApp no Vault'
       where id = _a.id;
      continue;
    end if;

    _texto := case _a.tipo
      when 'teste' then '🧪 *Teste do aviso da limpeza de dados (LGPD)*'
        || E'\n\nPode ignorar. Se a limpeza falhar de verdade, o aviso chega por aqui.'
      when 'nao_rodou' then '⚠️ *A limpeza de dados do site (LGPD) não rodou*'
        || E'\n\nEla roda toda noite, às 00h15, e não há registro da última rodada.'
        || E'\n\nNenhuma venda é afetada. Abra um chat do site para ver.'
      else '⚠️ *A limpeza de dados do site (LGPD) falhou*'
        || E'\n\nRodada de ' || to_char(_a.rodou_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24"h"MI')
        || E'\n\nO que não foi limpo:\n'
        || (select string_agg('• ' || replace(k, '_', ' '), E'\n' order by k) from jsonb_object_keys(_a.erros) k)
        || E'\n\nNenhuma venda é afetada. Abra um chat do site para ver.'
    end;
    update public.lgpd_limpezas
       set aviso_pedido_id = net.http_post(
             url := rtrim(_evo ->> 'base_url', '/') || '/message/sendText/' || (_evo ->> 'instance'),
             headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', _evo ->> 'api_key'),
             body := jsonb_build_object('number', _para, 'text', _texto),
             timeout_milliseconds := 20000),
           aviso_tentativas = aviso_tentativas + 1
     where id = _a.id;
    _mandados := _mandados + 1;
  end loop;

  return jsonb_build_object('mandados', _mandados);
end;
$$;
revoke all on function public.vigiar_limpeza_lgpd(boolean) from public, anon, authenticated;
grant execute on function public.vigiar_limpeza_lgpd(boolean) to service_role;

-- 9h00, 9h10, 9h20 e 9h30 de Brasília. O robô da limpeza (`lgpd-retention-daily`) não muda.
select cron.schedule('vigia-limpeza-lgpd', '0,10,20,30 12 * * *', ' select public.vigiar_limpeza_lgpd(); ');

-- 6) Conferir o código de acesso, com teto de códigos errados por endereço --------------------
-- O Wi-Fi do evento põe a fila inteira atrás do mesmo endereço, e por isso o teto de PEDIDOS subiu.
-- Sozinho, isso deixava quem gira muitas contas testar 1.200 códigos por hora. Aqui só o ERRO conta:
-- quem digita certo não gasta nada, e a fila anda. São 40 erros de folga, e cada erro sai da conta
-- em 1 minuto (60 por hora, sem parar). Passou, o endereço espera até 1 minuto.
--   · Uma operação só: a linha do endereço fica travada do começo ao fim, então chamadas ao mesmo
--     tempo passam uma de cada vez, e nenhuma é comparada depois de o teto encher.
--   · O teto é visto ANTES de olhar o código: barrado, não se sabe se ele estava certo nem se
--     existe, e nada é gasto dele (nem tentativa, nem o código).
--   · As 5 tentativas de cada código também moram aqui, pelo mesmo motivo.
-- Recebe só o hash (`sha256(id:código)`): o código não passa pelo banco nem pelo log dele.
create or replace function public.conferir_codigo_de_acesso(_desafio uuid, _hash text, _ip text)
returns jsonb
language plpgsql volatile security definer
set search_path = public, pg_temp
as $$
declare
  _folga      constant integer  := 40;
  _um_erro    constant interval := interval '1 minute';
  _tentativas constant integer  := 5;
  _chave  text := 'codigo:errado:ip:' || coalesce(nullif(_ip, ''), 'unknown');
  _l      public.auth_rate_limits%rowtype;
  _c      public.auth_codigos%rowtype;
  _agora  timestamptz;
  _sairam integer;
  _erros  integer;
  _desde  timestamptz;
begin
  insert into public.auth_rate_limits (bucket_key, attempts) values (_chave, 0)
  on conflict (bucket_key) do update set last_attempt_at = now()
  returning * into _l;

  -- A hora é lida depois da trava: quem esperou na fila não pode usar um relógio atrasado.
  _agora  := clock_timestamp();
  _sairam := greatest(0, floor(extract(epoch from _agora - _l.window_start) / extract(epoch from _um_erro)))::integer;
  _erros  := greatest(0, _l.attempts - _sairam);
  _desde  := case when _erros = 0 then _agora else _l.window_start + _sairam * _um_erro end;

  if _erros >= _folga then
    return jsonb_build_object('ok', false, 'erro', 'muitos_erros',
      'espere', greatest(1, ceil(extract(epoch from _desde + _um_erro - _agora)))::integer);
  end if;

  select * into _c from public.auth_codigos where id = _desafio for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  if _c.usado_em is not null or _c.tentativas >= _tentativas then
    return jsonb_build_object('ok', false, 'erro', 'queimado');
  end if;
  if _c.expira_em < _agora then return jsonb_build_object('ok', false, 'erro', 'expirado'); end if;

  if _c.codigo_hash = _hash then
    return jsonb_build_object('ok', true, 'desafio', jsonb_build_object('id', _c.id, 'proposito', _c.proposito,
      'canal', _c.canal, 'destino', _c.destino, 'cpf', _c.cpf, 'user_id', _c.user_id, 'nome', _c.nome));
  end if;

  update public.auth_rate_limits set attempts = _erros + 1, window_start = _desde where bucket_key = _chave;
  update public.auth_codigos
     set tentativas = _c.tentativas + 1,
         usado_em = case when _c.tentativas + 1 >= _tentativas then _agora end
   where id = _c.id;
  if _c.tentativas + 1 >= _tentativas then return jsonb_build_object('ok', false, 'erro', 'queimado'); end if;
  return jsonb_build_object('ok', false, 'erro', 'codigo_invalido', 'restantes', _tentativas - _c.tentativas - 1);
end;
$$;
revoke all on function public.conferir_codigo_de_acesso(uuid, text, text) from public, anon, authenticated;
grant execute on function public.conferir_codigo_de_acesso(uuid, text, text) to service_role;

-- A API relê as funções na hora.
notify pgrst, 'reload schema';
