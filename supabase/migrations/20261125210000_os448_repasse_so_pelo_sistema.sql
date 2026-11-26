-- ============================================================================
-- OS-448 · Repasse de um evento só pelo sistema (25/11/2026)
--
-- POR QUÊ
--   `base_de_repasse(_event_id)` e `resumo_repasse_do_evento(_event_id)` são
--   SECURITY DEFINER e estavam abertas para `authenticated`: qualquer conta
--   logada (até papel "cliente") lia o dinheiro de qualquer evento (base, já
--   pago, já pedido, disponível). Nenhuma das duas confere o dono do evento.
--   Achado pelo revisor da OS-442 em 18/11 (a conta de testes leu o Fogo).
--
-- O QUE MUDA
--   Só a permissão de executar. O corpo das duas funções não muda.
--   Fecha para `public`, `anon` e `authenticated`; fica para `service_role`
--   (e para o dono, `postgres`, que sempre pode).
--
-- QUEM CONTINUA CHAMANDO (conferido em 19/11 e de novo em 25/11)
--   - No banco: `gestao_repasse_extrato`, `request_payout`,
--     `casa_pedir_repasse`, `admin_reembolsos_listar` e a própria
--     `resumo_repasse_do_evento` (chama `base_de_repasse`). Todas SECURITY
--     DEFINER com dono `postgres`: rodam como o dono, então o revoke não as
--     atinge. Nenhuma view, policy, cron ou função SECURITY INVOKER cita as duas.
--   - Edges `aviso-repasse`, `aviso-reembolso` e `gestao-sales-export`: chamam
--     com o cliente da chave de serviço (`service_role`).
--   - O front do site, a gestão, o totem e o FestPay não chamam as duas por rpc.
--
-- CUIDADO PARA O FUTURO
--   `create or replace function` guarda estas permissões. Se alguém fizer
--   `drop function` e criar de novo, o Supabase devolve o execute para
--   `anon` e `authenticated`: repetir estas quatro linhas na mesma migration.
--
-- COMO VOLTAR ATRÁS
--   grant execute on function public.base_de_repasse(uuid) to authenticated;
--   grant execute on function public.resumo_repasse_do_evento(uuid) to authenticated;
-- ============================================================================

revoke all on function public.base_de_repasse(uuid) from public, anon, authenticated;
grant execute on function public.base_de_repasse(uuid) to service_role;

revoke all on function public.resumo_repasse_do_evento(uuid) from public, anon, authenticated;
grant execute on function public.resumo_repasse_do_evento(uuid) to service_role;
