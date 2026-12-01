-- ============================================================================
-- OS-476 · Vigia do e-mail: parar de gritar à toa (01/12/2026)
--
-- POR QUE EXISTE: o vigia do e-mail (OS-403, `20261107190000`) mandou dois
-- avisos "E-MAIL DO SITE FALHANDO" ao Gabriel sem o e-mail ter caído:
--
--   A. 01/12 09h32, "4 de 6 pessoas pediram o código e não usaram". Uma das 4
--      pediu às 09h20 e 09h22 e criou a conta com o código das 09h24. O item 3
--      só olhava os códigos pedidos de 70 a 10 min atrás e não enxergava o
--      código mais novo da MESMA pessoa. O certo era 3 de 6, abaixo do mínimo
--      de 4: sem alarme.
--   B. 09/11 08h17, "1 código de acesso não saiu. O Resend recusou o envio".
--      Era um e-mail digitado errado (`...@gmail.c`, final de 1 letra), dois
--      pedidos queimados em 0,3 s. Endereço que não existe não é e-mail
--      falhando. (O recado do Resend não fica gravado para o código; "recusou
--      por endereço inválido" é leitura do tempo e do formato.)
--
-- O QUE MUDA (só a função `envio_de_email_saude`, mesma assinatura, mesmo
-- retorno, mesmas permissões):
--   1. Item 3 (código pedido e não usado): quem é contado continua sendo quem
--      pediu código por e-mail de 70 a 10 min atrás. Mas a pessoa conta como
--      "usou" se QUALQUER código dela, pedido de 70 min atrás até agora, foi
--      usado até agora. O "até agora" é o `_t` da chamada, para a função dar a
--      mesma resposta quando roda com `_agora` no passado.
--   2. Itens 1 e 3: destino que não tem formato de e-mail (`algo@dominio.final`,
--      final com 2 caracteres ou mais, sem espaço, um `@` só) fica fora da
--      conta. Limite conhecido: endereço errado com formato válido
--      (`gmail.coma`, `gmail.com.br`) continua contando no item 3, porque o
--      Resend aceita e só devolve depois.
--
-- O QUE NÃO MUDA: tabelas, `vigia_email_texto`, `vigiar_envio_de_email`, o
-- agendamento `vigia-do-email`, a régua (4 pessoas e 20%), o texto do aviso,
-- o item 2 (confirmação de compra) e nenhum e-mail de cliente.
--
-- Como voltar atrás: rodar de novo o bloco da função em
-- `20261107190000_os403_vigia_do_email.sql` (linhas 122 a 229; cópia em
-- `_docs/os476/volta-funcao-antiga.sql`, na raiz do workspace).
-- ============================================================================

create or replace function public.envio_de_email_saude(_agora timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  _t      timestamptz := coalesce(_agora, now());
  _v      public.vigia_do_email%rowtype;
  _jan    interval;
  _fc     integer;
  _fc_ult timestamptz;
  _fo     integer;
  _fo_ult timestamptz;
  _presas integer;
  _erro   text;
  _pes    integer;
  _trav   integer;
  _trav_alarme boolean;
  -- Formato de e-mail possível: algo@dominio.final, final com 2 ou mais
  -- caracteres. Quem não passa (ex.: `x@gmail.c`) fica fora dos itens 1 e 3.
  _formato constant text := '^[^@[:space:]]+@([a-z0-9-]+\.)+[a-z0-9-]{2,}$';
begin
  select * into _v from public.vigia_do_email where alvo = 'email';
  _jan := make_interval(mins => coalesce(_v.janela_falha_min, 15));

  -- 1. Código que não saiu (o Resend recusou e o desafio foi queimado sem prova).
  --    Cadastro: em qualquer tempo. Os outros: só em menos de 5 s.
  --    Endereço sem formato de e-mail não conta (OS-476).
  select count(*), max(a.criado_em) into _fc, _fc_ult
    from public.auth_codigos a
   where a.canal = 'email'
     and a.destino ~* _formato
     and a.criado_em > _t - _jan and a.criado_em <= _t
     and a.usado_em is not null
     and (a.proposito = 'cadastro' or a.usado_em - a.criado_em < interval '5 seconds')
     and a.provado_em is null
     and coalesce(a.tentativas, 0) = 0
     and not exists (
           select 1 from public.auth_codigos b
            where b.destino = a.destino and b.proposito = a.proposito and b.id <> a.id
              and b.criado_em between a.usado_em - interval '3 seconds' and a.usado_em + interval '3 seconds');

  -- 2. Confirmação de compra que não saiu, ou presa no meio do envio.
  select count(*), max(n.created_at) into _fo, _fo_ult
    from public.order_email_notifications n
   where n.status = 'failed'
     and n.error_code in ('resend_error', 'missing_resend_key', 'unhandled')
     and n.created_at > _t - _jan and n.created_at <= _t;

  select count(*) into _presas
    from public.order_email_notifications n
   where n.status = 'sending'
     and coalesce(n.claimed_at, n.created_at) between _t - interval '1 day' and _t - interval '10 minutes';

  -- O recado do Resend, sem endereço de e-mail nem link (vai para o WhatsApp).
  select left(regexp_replace(regexp_replace(coalesce(n.error_message, n.error_code),
           '[^[:space:]<>"'']+@[^[:space:]<>"'']+', '<e-mail>', 'g'),
           'https?://[^[:space:])"]+', '<endereço>', 'g'), 90)
    into _erro
    from public.order_email_notifications n
   where n.status = 'failed'
     and n.error_code in ('resend_error', 'missing_resend_key', 'unhandled')
     and n.created_at > _t - _jan and n.created_at <= _t
   order by n.created_at desc
   limit 1;

  -- 3. Pessoas que pediram código por e-mail (70 a 10 min atrás) e não usaram
  --    nenhum. "Usou" olha TODOS os códigos da pessoa de 70 min atrás até agora
  --    (OS-476): quem pediu de novo e conseguiu com o código mais novo usou.
  with c as (
    select a.destino,
           a.criado_em,
           ((a.provado_em is not null and a.provado_em <= _t)
            or (a.proposito <> 'cadastro'
                and a.usado_em is not null
                and a.usado_em <= _t
                and a.usado_em - a.criado_em >= interval '5 seconds'
                and not exists (
                      select 1 from public.auth_codigos b
                       where b.destino = a.destino and b.proposito = a.proposito and b.id <> a.id
                         and b.criado_em between a.usado_em - interval '3 seconds' and a.usado_em + interval '3 seconds'))) as usou
      from public.auth_codigos a
     where a.canal = 'email'
       and a.destino ~* _formato
       and a.criado_em > _t - interval '70 minutes'
       and a.criado_em <= _t
  ), p as (
    select destino, bool_or(usou) as usou
      from c
     group by destino
    -- só entra na conta quem tem pedido com mais de 10 min (o código vale 10)
    having bool_or(criado_em <= _t - interval '10 minutes')
  )
  select count(*), count(*) filter (where not usou) into _pes, _trav from p;

  _trav_alarme := _trav >= coalesce(_v.travadas_min, 4)
                  and _trav * 100 >= coalesce(_v.travadas_pct, 20) * greatest(_pes, 1);

  return jsonb_build_object(
    'em', _t,
    'janela_min', extract(epoch from _jan)::integer / 60,
    'codigos_nao_sairam', _fc,
    'confirmacoes_nao_sairam', _fo,
    'confirmacoes_presas', _presas,
    'erro_resend', _erro,
    'pessoas_pediram', _pes,
    'pessoas_sem_usar', _trav,
    'travadas_alarme', _trav_alarme,
    'ultima_falha_em', greatest(_fc_ult, _fo_ult),
    'recusas', _fc + _fo,
    'problema', (_fc + _fo) > 0 or _trav_alarme,   -- presa não entra: avisa à parte, uma vez
    'motivo', case
                when (_fc + _fo) > 0 then 'falha'
                when _trav_alarme then 'sem_uso'
              end
  );
end;
$fn$;
revoke all on function public.envio_de_email_saude(timestamptz) from public, anon, authenticated;
grant execute on function public.envio_de_email_saude(timestamptz) to service_role;
