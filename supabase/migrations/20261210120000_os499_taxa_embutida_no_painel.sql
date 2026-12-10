-- OS-499 (10/12/2026): o painel do produtor passa a MOSTRAR a taxa embutida.
--
-- Nos lotes "Sem taxa" (OS-426) quem paga a taxa de serviço é o produtor: o banco já a
-- tira do valor do ingresso em `order_producer_value`, mas o painel não tinha como
-- saber quanto foi, e a régua escondia esse valor num "fica fora da sua conta" junto
-- com o juro do cartão. No Fogo & Fumaça eram R$ 5.661,60 de taxa retida pela FestPag
-- que não apareciam em lugar nenhum (o Gabriel olhou a tela e achou que estava tudo
-- errado).
--
-- Função NOVA e só aditiva: nada do que já existe muda. A taxa embutida de um pedido é
-- a diferença entre o valor do ingresso ANTES da taxa (face − cupom − reembolsado) e o
-- valor para o produtor (`order_producer_value`). Assim ela sai da MESMA conta que paga
-- o repasse, inclusive nas vendas antigas sem `taxa_absorvida_pct` gravado (o banco cobra
-- pela taxa do evento) e na parte reembolsada (a taxa sai junto). Pedido sem lote "Sem
-- taxa" dá 0.
--
-- Mesmo portão da `producer_order_values`: o dono do evento ou o admin da casa.

create or replace function public.producer_order_fee_split(p_order_ids uuid[])
returns table(order_id uuid, taxa_embutida numeric)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select o.id,
         greatest(
           round(
             public.order_producer_value_bruto(o)
             - coalesce((select sum(r.valor_ingressos)
                           from public.reembolsos r
                          where r.order_id = o.id
                            and r.status in ('solicitado', 'aprovado', 'pago')), 0)
             - public.order_producer_value(o),
             2),
           0)
    from public.orders o
   where o.id = any (p_order_ids)
     and (
       exists (select 1 from public.events e where e.id = o.event_id and e.producer_id = auth.uid())
       or public.has_role(auth.uid(), 'admin'::app_role)
     );
$function$;

revoke all on function public.producer_order_fee_split(uuid[]) from public, anon;
grant execute on function public.producer_order_fee_split(uuid[]) to authenticated, service_role;
