/**
 * orderProducerValues — pede ao banco o valor do ingresso de cada pedido
 * PARA O PRODUTOR (face, sem taxa de conveniência e sem juro de parcela).
 *
 * POR QUE NO BANCO E NÃO AQUI
 * A face de cada venda mora em `order_line_face`, gravada no ato da compra.
 * O produtor não enxerga essa tabela (RLS), e a conta "total − taxa" que o
 * painel fazia sozinho dava ao produtor o JURO do cartão parcelado da rota do
 * Marcel (Oktoberfest, 08/09/2026: R$ 23.129,53 quebrados num evento de
 * ingresso a R$ 200). A fórmula única é `order_producer_value`, no banco — a
 * mesma que `request_payout` usa para gerar o valor a pagar. A RPC
 * `producer_order_values` só a serve em lote.
 *
 * FALHA ALTO DE PROPÓSITO
 * Se a RPC não responder, quem chama recebe o erro e a tela mostra que não
 * conseguiu calcular — em vez de cair na conta antiga e exibir um número
 * errado com cara de certo. Em dinheiro, tela sem número é melhor que tela
 * mentindo.
 */
import { supabase } from '@/integrations/supabase/client';

const CHUNK = 500;

export type WithProducerValue<T> = T & { producer_value: number | null };

export async function attachProducerValues<T extends { id: string }>(
  orders: T[],
): Promise<WithProducerValue<T>[]> {
  if (orders.length === 0) return [];

  const values = new Map<string, number>();
  for (let i = 0; i < orders.length; i += CHUNK) {
    const ids = orders.slice(i, i + CHUNK).map((o) => o.id);
    const { data, error } = await supabase.rpc('producer_order_values', { p_order_ids: ids });
    if (error) {
      throw new Error(`Não foi possível calcular o valor dos ingressos: ${error.message}`);
    }
    for (const row of data || []) {
      if (row.producer_value != null) values.set(row.order_id, Number(row.producer_value));
    }
  }

  return orders.map((o) => ({ ...o, producer_value: values.get(o.id) ?? null }));
}

const ORDERS_PAGE = 1000;

export interface PaidOrderRow {
  id: string;
  event_id: string;
  status: string;
  total_amount: number;
  service_fee_amount: number | null;
  sale_origin: string | null;
  created_at: string;
}

/**
 * Pedidos pagos (paid/completed) dos eventos, já com o valor de face de cada um.
 * É o que alimenta a receita do início do painel e da lista "Meus Eventos" — a
 * mesma conta do painel do evento (OS-136, 06/10/2026).
 *
 * Paginado: o banco devolve no máximo 1000 linhas por consulta, e um produtor
 * com vários eventos passa disso sem aviso (a soma sairia menor, calada).
 */
export async function fetchPaidOrdersWithProducerValue(
  eventIds: string[],
): Promise<WithProducerValue<PaidOrderRow>[]> {
  if (eventIds.length === 0) return [];
  const rows: PaidOrderRow[] = [];
  for (let from = 0; ; from += ORDERS_PAGE) {
    const { data, error } = await supabase
      .from('orders')
      .select('id, event_id, status, total_amount, service_fee_amount, sale_origin, created_at')
      .in('event_id', eventIds)
      .in('status', ['paid', 'completed'])
      .order('id')
      .range(from, from + ORDERS_PAGE - 1);
    if (error) throw new Error(`Não foi possível ler os pedidos pagos: ${error.message}`);
    rows.push(...((data || []) as PaidOrderRow[]));
    if (!data || data.length < ORDERS_PAGE) break;
  }
  return attachProducerValues(rows);
}

/**
 * Taxa embutida de cada pedido (OS-499, 10/12/2026): nos lotes "Sem taxa" quem paga
 * a taxa de serviço é o produtor, e o banco já a tira do valor do ingresso. Aqui o
 * painel pergunta QUANTO foi, para mostrar a taxa que a FestPag retém em vez de
 * escondê-la. A conta é do banco (`producer_order_fee_split` = valor antes da taxa −
 * `order_producer_value`), a mesma que paga o repasse.
 *
 * NÃO falha alto, ao contrário de `attachProducerValues`: a taxa embutida só explica
 * a conta, não muda o que o produtor recebe. Se a função não responder (migration
 * ainda não aplicada, rede), devolve null e a régua mostra "—" nesse número, com o
 * resto da conta de pé.
 */
export async function fetchTaxaEmbutida(orderIds: string[]): Promise<Map<string, number> | null> {
  const out = new Map<string, number>();
  if (orderIds.length === 0) return out;
  // A função é nova e ainda não está no types.ts gerado: chamada sem tipo.
  // `bind`: o rpc usa o próprio client por dentro; solto, ele perde a referência.
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: unknown }>;
  try {
    for (let i = 0; i < orderIds.length; i += CHUNK) {
      const ids = orderIds.slice(i, i + CHUNK);
      const { data, error } = await rpc('producer_order_fee_split', { p_order_ids: ids });
      if (error) return null;
      for (const row of (data as { order_id: string; taxa_embutida: number | string | null }[]) || []) {
        const v = Number(row.taxa_embutida);
        if (Number.isFinite(v) && v > 0) out.set(row.order_id, v);
      }
    }
    return out;
  } catch {
    return null;
  }
}
