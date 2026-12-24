
-- Dinheiro aprovado sempre vira ingresso ou aviso para a casa (OS-551, 23/12/2026).
--
-- Nasceu do check-up de 22/12 (achados S2, S4 e S18). Três funções, nenhuma tabela, coluna,
-- índice, gatilho ou regra de acesso muda:
--
--   1) `flag_order_paid_no_delivery` (já existe, mesma assinatura): a bandeira "pago sem
--      entrega" só pegava pedido de POLTRONA (exigia ingresso com `event_seat_id`). Em venda
--      por lote, que é a maioria, ela não fazia nada e devolvia `false`, que ninguém lia.
--      Agora vale para qualquer pedido pago e não entregue. Continua marcando uma vez só
--      (`review_status is null`) e nunca marca pedido que já foi entregue ou já teve o
--      dinheiro devolvido.
--   2) `confirmar_porta_atrasado` (nova): a maquininha avisa que cobrou e o pedido já venceu
--      (internet ruim na portaria). Guarda o comprovante (NSU), emite se ainda há lugar no
--      lote, e, se não há, marca para análise da casa. Tudo numa transação só, e o comprovante
--      é guardado primeiro, inclusive quando a resposta é "tente de novo".
--   3) `pix_falhas_seguidas` (nova): diz se é hora de avisar a casa que o Pix do site parou
--      de nascer: três falhas seguidas, sem um Pix bom no meio, no máximo um aviso por hora.
--
-- Quem chama as três é só a chave de servidor (edges).
--
-- ⚠️ ORDEM DA SUBIDA: esta migration ANTES das edges da OS-551. Edge nova com banco velho:
-- a confirmação atrasada da maquininha responde erro 500 (o aparelho insiste, nada se perde)
-- e o aviso do Pix não sai. Banco novo com edge velha: a bandeira passa a pegar lote; o resto
-- fica como hoje.
--
-- VOLTAR ATRÁS: recriar a `flag_order_paid_no_delivery` com o corpo da migration
-- 20260528195906 (o que muda é a condição do UPDATE e o texto `motivo`) e, só depois de as
-- edges voltarem, `drop function public.confirmar_porta_atrasado(uuid, text, jsonb, uuid);`
-- e `drop function public.pix_falhas_seguidas();`. Pedido já marcado continua marcado.

-- ---------------------------------------------------------------------------------------
-- 1) A bandeira "pago sem entrega" vale para ingresso de lote, não só para poltrona
-- ---------------------------------------------------------------------------------------
create or replace function public.flag_order_paid_no_delivery(
  _order_id uuid,
  _mp_payment_id text,
  _transaction_amount numeric,
  _order_status text
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _system_actor uuid := '95628c4a-8040-44ed-83c5-d6a5b8793926';
  _flagged int := 0;
begin
  if _order_id is null then
    raise exception 'missing_arg' using errcode = '22023';
  end if;

  update public.orders o
     set review_status = 'paid_no_delivery',
         -- O comprador lê o próprio pedido: aqui só entra o que é dele e texto neutro.
         review_reason = jsonb_build_object(
           'order_status', _order_status,
           'mp_payment_id', _mp_payment_id,
           'transaction_amount', _transaction_amount,
           'detected_at', now(),
           'flavor', 'b_terminal',
           'motivo', 'pagamento confirmado sem ingresso entregue (pedido '
                     || case _order_status
                          when 'expired'   then 'vencido'
                          when 'failed'    then 'recusado'
                          when 'cancelled' then 'cancelado'
                          when 'pending'   then 'pendente'
                          when 'paid'      then 'pago, sem ingresso'
                          else coalesce(_order_status, 'encerrado')
                        end || ')'),
         review_flagged_at = now(),
         updated_at = now()
   where o.id = _order_id
     and o.review_status is null
     -- Dinheiro já devolvido não é "pago sem entrega".
     and o.status not in ('refunded', 'charged_back')
     -- Pago só entra se não tem NENHUM ingresso nem produto (o caso `no_tickets` da
     -- apply_order_approved). Com ingresso, foi entregue: outra rotina promoveu no meio.
     and (o.status <> 'paid'
          or (not exists (select 1 from public.tickets t where t.order_id = o.id)
              and not exists (select 1 from public.order_product_items i where i.order_id = o.id)));
  get diagnostics _flagged = row_count;

  if _flagged > 0 then
    insert into public.audit_logs(actor_id, action, target_type, target_id, metadata)
    values (_system_actor, 'order_paid_no_delivery_detected', 'order', _order_id,
            jsonb_build_object('order_status', _order_status,
                               'mp_payment_id', _mp_payment_id,
                               'transaction_amount', _transaction_amount));
  end if;

  return _flagged > 0;
end;
$function$;

revoke all on function public.flag_order_paid_no_delivery(uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.flag_order_paid_no_delivery(uuid, text, numeric, text) to service_role;

-- ---------------------------------------------------------------------------------------
-- 2) A maquininha (ou o totem de ingresso) confirma o pagamento e o pedido já venceu
-- ---------------------------------------------------------------------------------------
--
-- O pedido da porta vale 30 minutos; o aparelho guarda a venda cobrada por 24 horas. Antes, a
-- confirmação que chegava depois do vencimento era recusada e o NSU, a única prova da
-- cobrança, ia para o lixo.
--
-- Devolve `resultado`:
--   'emitido'        havia lugar: pedido pago, ingressos válidos
--   'ja_pago'        outra tentativa do aparelho já tinha confirmado
--   'em_analise'     comprovante guardado e pedido marcado para a casa decidir (sem lugar no
--                    lote, pedido cancelado ou recusado, poltrona, produto). `motivo` diz qual.
--                    `sinalizou_agora` = foi esta chamada que marcou (é ela que avisa a casa).
--   'tente_de_novo'  o vencimento está acontecendo neste instante; o comprovante ficou guardado
--                    e o aparelho repete em segundos e cai num dos casos acima
--   'falhou'         a emissão deu erro; o comprovante ficou guardado e o aparelho repete.
--                    Dez minutos depois do primeiro aviso ainda dando erro: vira 'em_analise'.
--   'encerrado'      o dinheiro já foi devolvido (estorno ou contestação): o pedido não é tocado,
--                    o comprovante fica na auditoria
--   'pendente'       o pedido não venceu: é o caminho normal da edge
create or replace function public.confirmar_porta_atrasado(
  _order_id uuid,
  _payment_method text,
  _pos jsonb,
  _collaborator_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _sistema     uuid := '95628c4a-8040-44ed-83c5-d6a5b8793926';
  _cartao      boolean := _payment_method in ('card_credit', 'card_debit');
  _eletronico  boolean := _payment_method in ('card_credit', 'card_debit', 'pix');
  _nsu         text := nullif(btrim(_pos->>'nsu'), '');
  _nsu_host    text := nullif(btrim(_pos->>'nsu_host'), '');
  _autorizacao text := nullif(btrim(_pos->>'authorization_code'), '');
  _bandeira    text := nullif(btrim(_pos->>'card_brand'), '');
  _terminal    text := nullif(btrim(_pos->>'terminal_id'), '');
  _o           record;
  _lote        record;
  _aviso_em    timestamptz;
  _r           jsonb;
  _motivo      text;
  _erro        text;
  _sinalizou   boolean := false;
begin
  if _order_id is null or _payment_method is null
     or _payment_method not in ('card_credit', 'card_debit', 'cash', 'pix') then
    raise exception 'missing_arg' using errcode = '22023';
  end if;

  -- A linha do pedido travada até o fim: duas tentativas do mesmo aparelho não emitem duas
  -- vezes, e a rotina que vence pedidos não passa no meio.
  select id, status, sale_origin, review_status, total_amount, updated_at, payment_method,
         pos_nsu, pos_nsu_host, pos_authorization_code
    into _o
    from public.orders
   where id = _order_id
     for update;
  if not found then
    raise exception 'order_not_found:%', _order_id;
  end if;
  if _o.sale_origin is distinct from 'smartpos' then
    raise exception 'nao_e_da_porta' using errcode = '22023';
  end if;

  if _o.status = 'paid' then
    return jsonb_build_object('resultado', 'ja_pago', 'situacao', _o.status);
  end if;

  -- O AVISO ATRASADO FICA REGISTRADO, com o comprovante inteiro. O aparelho insiste a cada
  -- poucos segundos: sai uma vez, na primeira.
  select min(created_at) into _aviso_em
    from public.audit_logs
   where target_id = _order_id and action = 'collaborator_confirm_late';
  if _aviso_em is null then
    insert into public.audit_logs(actor_id, action, target_type, target_id, metadata)
    values (_sistema, 'collaborator_confirm_late', 'order', _order_id,
            jsonb_build_object('collaborator_id', _collaborator_id, 'payment_method', _payment_method,
                               'pos', _pos, 'order_status', _o.status, 'encerrado_em', _o.updated_at));
  end if;

  if _o.status in ('refunded', 'charged_back') then
    return jsonb_build_object('resultado', 'encerrado', 'situacao', _o.status);
  end if;

  -- O COMPROVANTE NO PEDIDO, antes de qualquer decisão: aconteça o que acontecer com o
  -- ingresso, a prova da cobrança fica nele. Vale o primeiro que chegou; um segundo,
  -- diferente (duas cobranças no mesmo pedido), vai inteiro para a auditoria.
  -- (Comparar com nulo dá nulo: campo que faltou num dos dois avisos não conta como diferença.)
  if _eletronico and (_nsu <> _o.pos_nsu or _nsu_host <> _o.pos_nsu_host
                      or _autorizacao <> _o.pos_authorization_code) then
    if not exists (select 1 from public.audit_logs
                    where target_id = _order_id
                      and action = 'collaborator_confirm_late_other_nsu'
                      and metadata->'pos' = _pos) then
      insert into public.audit_logs(actor_id, action, target_type, target_id, metadata)
      values (_sistema, 'collaborator_confirm_late_other_nsu', 'order', _order_id,
              jsonb_build_object('collaborator_id', _collaborator_id, 'payment_method', _payment_method,
                                 'pos', _pos, 'pos_nsu_do_pedido', _o.pos_nsu));
    end if;
  elsif _o.payment_method is distinct from _payment_method
     or (_eletronico and ((_o.pos_nsu is null and _nsu is not null)
                       or (_o.pos_nsu_host is null and _nsu_host is not null)
                       or (_o.pos_authorization_code is null and _autorizacao is not null))) then
    -- Só quando há o que guardar: o aparelho repete o mesmo aviso por horas.
    update public.orders
       set payment_method = _payment_method,
           pos_nsu                = case when _eletronico then coalesce(pos_nsu, _nsu) else pos_nsu end,
           pos_nsu_host           = case when _eletronico then coalesce(pos_nsu_host, _nsu_host) else pos_nsu_host end,
           pos_authorization_code = case when _eletronico then coalesce(pos_authorization_code, _autorizacao) else pos_authorization_code end,
           pos_card_brand         = case when _cartao then coalesce(pos_card_brand, _bandeira) else pos_card_brand end,
           pos_terminal_id        = case when _eletronico then coalesce(pos_terminal_id, _terminal) else pos_terminal_id end
     where id = _order_id;
  end if;

  if _o.status = 'pending' then
    return jsonb_build_object('resultado', 'pendente', 'situacao', _o.status);
  end if;

  -- A `expire-pending-orders` vence o pedido em passos separados: marca 'expired', devolve o
  -- lugar e, por último, cancela os ingressos. Ingresso ainda 'pending' num pedido que venceu
  -- agora há pouco = ela está no meio. Emitir aqui contaria o lugar duas vezes. Passados dois
  -- minutos ela morreu no meio, e o pedido segue pelo caminho de baixo. (Guardar o comprovante
  -- mexe em `updated_at` uma vez só: a espera recomeça no máximo uma vez.)
  if _o.status = 'expired'
     and _o.updated_at > now() - interval '2 minutes'
     and exists (select 1 from public.tickets where order_id = _order_id and status = 'pending') then
    return jsonb_build_object('resultado', 'tente_de_novo', 'situacao', _o.status);
  end if;

  -- Já está na mesa da casa: quem decide agora é gente. Não tenta de novo.
  if _o.review_status is not null then
    return jsonb_build_object('resultado', 'em_analise', 'situacao', _o.status,
                              'motivo', 'ja_em_analise', 'sinalizou_agora', false);
  end if;

  if _o.status <> 'expired' then
    -- Cancelado por alguém ou recusado, e mesmo assim cobrado: não se emite sozinho.
    _motivo := case _o.status when 'cancelled' then 'pedido_cancelado'
                              when 'failed'    then 'pedido_recusado'
                              else 'pedido_encerrado' end;
  elsif not exists (select 1 from public.tickets where order_id = _order_id) then
    _motivo := 'sem_ingresso';
  elsif exists (select 1 from public.tickets where order_id = _order_id
                 and (event_seat_id is not null or lot_id is null)) then
    _motivo := 'poltrona';
  elsif exists (select 1 from public.order_product_items where order_id = _order_id) then
    _motivo := 'produto';
  else
    -- VENCEU, MAS PODE HAVER LUGAR: reserva de novo, reabre e promove pela mesma função de
    -- sempre. Bloco próprio: deu errado no meio, desfaz a reserva e guarda só o comprovante.
    begin
      for _lote in
        select lot_id, count(*)::int as qtd
          from public.tickets
         where order_id = _order_id and status in ('cancelled', 'pending')
         group by lot_id
         order by lot_id
      loop
        -- A mesma trava da venda: lote ativo, não esgotado à mão e com lugar para todos.
        if not coalesce(public.reserve_lot_quantity(_lote.lot_id, _lote.qtd), false) then
          raise exception 'sem_vaga' using errcode = 'FP551';
        end if;
      end loop;

      update public.tickets set status = 'pending'
       where order_id = _order_id and status = 'cancelled';
      update public.orders set status = 'pending', expires_at = now() + interval '10 minutes'
       where id = _order_id and status = 'expired';

      _r := public.apply_order_approved(_order_id, null);
      if not coalesce((_r->>'first_transition')::boolean, false)
         or coalesce((_r->>'mismatch')::boolean, false) then
        raise exception 'nao_promoveu:%', _r;
      end if;
    exception
      when sqlstate 'FP551' then _motivo := 'sem_vaga';
      when others then _erro := sqlerrm;
    end;

    if _motivo is null and _erro is null then
      return jsonb_build_object('resultado', 'emitido', 'situacao', 'paid', 'first_transition', true);
    end if;

    if _erro is not null then
      -- Erro passageiro: o aparelho repete. Dez minutos errando é problema de verdade.
      if _aviso_em is null or _aviso_em > now() - interval '10 minutes' then
        return jsonb_build_object('resultado', 'falhou', 'situacao', _o.status, 'erro', left(_erro, 300));
      end if;
      _motivo := 'erro_ao_emitir';
    end if;
  end if;

  _sinalizou := public.flag_order_paid_no_delivery(
    _order_id, coalesce(_nsu, _nsu_host, _autorizacao), _o.total_amount, _o.status);
  if _sinalizou then
    update public.orders
       set review_reason = review_reason || jsonb_build_object(
             'origem', 'maquininha',
             'motivo', 'pago na maquininha com o pedido já '
                       || case _o.status when 'expired' then 'vencido' when 'cancelled' then 'cancelado'
                                         when 'failed' then 'recusado' else 'encerrado' end
                       || case _motivo when 'sem_vaga' then ' e sem lugar no lote'
                                       when 'erro_ao_emitir' then ' e a emissão deu erro'
                                       else '' end)
     where id = _order_id;
  end if;

  return jsonb_build_object('resultado', 'em_analise', 'situacao', _o.status, 'motivo', _motivo,
                            'sinalizou_agora', _sinalizou, 'erro', left(_erro, 300));
end;
$function$;

revoke all on function public.confirmar_porta_atrasado(uuid, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.confirmar_porta_atrasado(uuid, text, jsonb, uuid) to service_role;

-- ---------------------------------------------------------------------------------------
-- 3) O Pix do site parou de nascer: é hora de avisar a casa?
-- ---------------------------------------------------------------------------------------
--
-- A edge chama logo depois de gravar a falha no pedido. Conta as falhas seguidas (pedido Pix
-- do site sem id de transação e com o motivo da falha gravado) desde o último Pix que nasceu,
-- olhando no máximo um dia para trás. Três ou mais e nenhum aviso na última hora: devolve
-- `avisar: true` e já anota o aviso (`pix_falhando_avisado`), para duas falhas no mesmo
-- segundo não avisarem duas vezes. Se o aviso não sair, a edge anota
-- `pix_falhando_aviso_nao_saiu` com o id dele e a próxima falha avisa de novo.
create or replace function public.pix_falhas_seguidas()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  _sistema     uuid := '95628c4a-8040-44ed-83c5-d6a5b8793926';
  _desde       timestamptz;
  _quantas     int;
  _compradores int;
  _primeira    timestamptz;
  _motivo      text;
  _aviso       uuid;
begin
  perform pg_advisory_xact_lock(hashtext('pix_falhas_seguidas'));

  select greatest(coalesce(max(created_at), '-infinity'::timestamptz), now() - interval '24 hours')
    into _desde
    from public.orders
   where sale_origin = 'online' and payment_method = 'pix'
     and provider_transaction_id is not null
     and created_at > now() - interval '24 hours';

  select count(*)::int,
         count(distinct coalesce(user_id::text, customer_cpf, customer_email))::int,
         min(created_at),
         (array_agg(mp_status_detail order by created_at desc))[1]
    into _quantas, _compradores, _primeira, _motivo
    from public.orders
   where sale_origin = 'online' and payment_method = 'pix'
     and provider_transaction_id is null
     -- O começo que `_shared/motivoDaFalha.ts` põe em todo motivo de falha.
     and mp_status_detail ~ '^(recusa|indisponivel|erro) '
     and created_at > _desde;

  if _quantas < 3 then
    return jsonb_build_object('avisar', false, 'quantas', _quantas);
  end if;

  if exists (
    select 1 from public.audit_logs a
     where a.action = 'pix_falhando_avisado'
       and a.created_at > now() - interval '1 hour'
       and not exists (select 1 from public.audit_logs n
                        where n.action = 'pix_falhando_aviso_nao_saiu'
                          and n.metadata->>'aviso' = a.id::text)
  ) then
    return jsonb_build_object('avisar', false, 'quantas', _quantas, 'porque', 'avisado_ha_menos_de_1h');
  end if;

  insert into public.audit_logs(actor_id, action, target_type, target_id, metadata)
  values (_sistema, 'pix_falhando_avisado', 'system', null,
          jsonb_build_object('quantas', _quantas, 'compradores', _compradores,
                             'primeira', _primeira, 'ultimo_motivo', left(_motivo, 200)))
  returning id into _aviso;

  return jsonb_build_object('avisar', true, 'aviso', _aviso, 'quantas', _quantas,
                            'compradores', _compradores, 'primeira', _primeira,
                            'ultimo_motivo', left(_motivo, 200));
end;
$function$;

revoke all on function public.pix_falhas_seguidas() from public, anon, authenticated;
grant execute on function public.pix_falhas_seguidas() to service_role;
