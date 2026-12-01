import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { supabasePublic } from '@/integrations/supabase/publicClient';
import { buscarPaginaDaLista } from '@/hooks/useListaDeAlunos';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { getEventEndInstant } from '@/lib/eventTime';
import { fetchLotSales, sumLotSales } from '@/hooks/useLotSales';
import { fetchPaidOrdersWithProducerValue } from '@/lib/orderProducerValues';
import { computeProducerFinance } from '@/lib/producerFinance';
import { mensagemDeErro } from '@/lib/painelDoProdutor';


export type EventType = 'ingresso' | 'mesa' | 'hibrido';

export interface Event {
  id: string;
  producer_id: string;
  slug?: string | null;
  title: string;
  description: string | null;
  short_description: string | null;
  date: string;
  time: string;
  end_date: string | null;
  end_time: string | null;
  venue: string;
  city: string;
  state: string;
  address: string | null;
  category: string | null;
  image_url: string | null;
  is_hot: boolean;
  status: 'draft' | 'published' | 'cancelled' | 'finished';
  event_type: EventType;
  fake_scarcity_enabled: boolean | null;
  fake_scarcity_percentage: number | null;
  table_map_id: string | null;
  /** Se o mapa de assentos/camarotes aparece no site. Falso = só venda pelo painel. */
  seat_map_public: boolean;
  /** Falso = evento PRIVADO: some da home e das listagens, abre só por link direto. Continua vendendo. */
  is_public: boolean;
  map_snapshot_at: string | null;
  created_at: string;
  updated_at: string;
  event_lots?: Array<{
    id: string;
    price: number;
    total_quantity: number;
    sold_quantity: number;
    reserved_quantity?: number;
    is_active?: boolean;
    // Só a vitrine pública (usePublicEvents) traz estes: é a agenda do lote.
    manually_sold_out?: boolean;
    sales_start_type?: string;
    start_date?: string | null;
    end_date?: string | null;
    starts_after_lot_id?: string | null;
    /** Lote que só sai pelo link de cortesia (OS-313): nunca aparece à venda. */
    retirada_publica?: boolean | null;
    /** Lote escondido (OS-405): só pelo link de venda, nunca na vitrine. */
    escondido?: boolean | null;
  }>;
  /** Só a vitrine pública, e só evento de poltrona sem lote (OS-477): menor preço de
   *  poltrona que dá para comprar agora. null = nenhuma disponível. Ausente = não é
   *  evento de poltrona, ou a leitura falhou (o cartão segue como antes). */
  poltrona_min_price?: number | null;
  /** Evento de poltrona sem nenhuma poltrona disponível (e com poltrona cadastrada): vira "Esgotado" (OS-477). */
  poltrona_esgotada?: boolean;
  /** A leitura das poltronas ainda não voltou: o cartão mostra um traço de carregando no lugar do preço (OS-477). */
  poltrona_pendente?: boolean;
  /** Receita no valor de face (sem taxa, sem juro, sem cortesia). null = o cálculo falhou. */
  paid_revenue?: number | null;
  /** Vendidos de verdade: pago, sem cortesia. null = a contagem falhou. */
  sold_count?: number | null;
  courtesy_count?: number;
}

export interface EventFormData {
  title: string;
  description?: string;
  short_description?: string;
  date: string;
  time: string;
  end_date?: string;
  end_time?: string;
  venue: string;
  city: string;
  state: string;
  address?: string;
  category?: string;
  image_url?: string;
  is_hot?: boolean;
  status?: 'draft' | 'published' | 'cancelled' | 'finished';
  event_type?: EventType;
  fake_scarcity_enabled?: boolean;
  fake_scarcity_percentage?: number;
  table_map_id?: string | null;
  /** Falso = evento privado (não listado). Ausente = público, como sempre foi. */
  is_public?: boolean;
}

export function useEvents() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: events, isLoading, error } = useQuery({
    queryKey: ['producer-events', user?.id],
    queryFn: async () => {
      if (!user) return [];
      
      // Lista de produtor: enumeramos colunas para evitar puxar map_snapshot (jsonb pesado).
      const { data, error } = await supabase
        .from('events')
        .select(`
          id, producer_id, producer_profile_id, slug, title, description, short_description,
          date, time, end_date, end_time, venue, city, state, address, category, image_url,
          is_hot, status, event_type, fake_scarcity_enabled, fake_scarcity_percentage,
          table_map_id, seat_map_public, is_public, map_snapshot_at, created_at, updated_at,
          event_lots ( id, price, total_quantity, sold_quantity, reserved_quantity, is_active )
        `)
        .eq('producer_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      // cast: types.ts é auto-gerado e ainda não tem `seat_map_public`.
      const eventsList = (data || []) as unknown as Event[];
      const eventIds = eventsList.map(e => e.id);

      if (eventIds.length > 0) {
        // Receita = valor de face, a mesma conta do painel do evento (fonte única em
        // src/lib/producerFinance.ts): sem taxa de conveniência, sem juro de parcela
        // e sem cortesia. Antes somava `total_amount`, o que o COMPRADOR pagou
        // (OS-136, 06/10/2026). Se o cálculo falhar, a lista mostra "—" em vez de
        // um número errado com cara de certo.
        try {
          const paidOrders = await fetchPaidOrdersWithProducerValue(eventIds);
          const ordersByEvent = new Map<string, typeof paidOrders>();
          paidOrders.forEach((o) => {
            const list = ordersByEvent.get(o.event_id) || [];
            list.push(o);
            ordersByEvent.set(o.event_id, list);
          });
          eventsList.forEach(e => {
            e.paid_revenue = computeProducerFinance(ordersByEvent.get(e.id)).total;
          });
        } catch (err) {
          console.warn('[useEvents] receita falhou', err);
          eventsList.forEach(e => {
            e.paid_revenue = null;
          });
        }

        // "Vendidos" = pago, sem cortesia; cortesia à parte (decisão do Gabriel, 02/10/2026).
        // Se a contagem falhar, a lista mostra "—" e o resto da página segue.
        try {
          const vendasPorLote = await fetchLotSales(eventIds);
          eventsList.forEach(e => {
            const vendas = sumLotSales(vendasPorLote, (e.event_lots || []).map(l => l.id));
            e.sold_count = vendas.vendidos;
            e.courtesy_count = vendas.cortesias;
          });
        } catch (err) {
          console.warn('[useEvents] contagem de vendidos falhou', err);
          eventsList.forEach(e => {
            e.sold_count = null;
            e.courtesy_count = 0;
          });
        }
      }

      return eventsList;
    },
    enabled: !!user,
  });

  const createEvent = useMutation({
    mutationFn: async (eventData: EventFormData) => {
      if (!user) throw new Error('Usuário não autenticado');

      // Fetch producer_profile_id for dual-write
      const { data: memberData } = await supabase
        .from('producer_members')
        .select('producer_profile_id')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .limit(1)
        .maybeSingle();

      const { data, error } = await supabase
        .from('events')
        .insert({
          ...eventData,
          producer_id: user.id,
          producer_profile_id: memberData?.producer_profile_id || null,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['producer-events'] });
      toast.success('Evento criado com sucesso!');
    },
    onError: (error: Error) => {
      toast.error(mensagemDeErro(error, 'Erro ao criar evento'));
    },
  });

  const updateEvent = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<EventFormData> }) => {
      const { data: updatedEvent, error } = await supabase
        .from('events')
        .update(data)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      return updatedEvent;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['producer-events'] });
      toast.success('Evento atualizado com sucesso!');
    },
    onError: (error: Error) => {
      toast.error(mensagemDeErro(error, 'Erro ao atualizar evento'));
    },
  });

  const deleteEvent = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('events')
        .delete()
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['producer-events'] });
      toast.success('Evento excluído com sucesso!');
    },
    onError: (error: Error & { hint?: string }) => {
      // A recusa do banco para evento com pedido já vem em português e completa
      // (gatilho trg_evento_com_pedido_nao_se_apaga): mostra como veio (OS-408).
      if (error.hint === 'evento_com_pedidos' || /não pode ser excluído/i.test(error.message ?? '')) {
        toast.error(error.message);
        return;
      }
      toast.error(mensagemDeErro(error, 'Erro ao excluir evento'));
    },
  });

  const _now = new Date();
  const activeEvents = events?.filter(e => e.status === 'published' && getEventEndInstant(e) >= _now) || [];
  const pastEvents = events?.filter(e => e.status === 'finished' || (e.status !== 'draft' && getEventEndInstant(e) < _now)) || [];
  const draftEvents = events?.filter(e => e.status === 'draft') || [];


  return {
    events,
    activeEvents,
    pastEvents,
    draftEvents,
    isLoading,
    error,
    createEvent,
    updateEvent,
    deleteEvent,
  };
}

export function useEvent(idOrSlug: string | undefined) {
  return useQuery({
    queryKey: ['event', idOrSlug],
    queryFn: async () => {
      if (!idOrSlug) return null;

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
      const select = '*, producer_profiles ( brand_name, logo_url, meta_pixel_id, tracking_enabled )';

      // Try slug first (most public URLs), fall back to id (legacy/UUID links)
      const lookup = async (client: any) => {
        let { data, error } = await client
          .from('events')
          .select(select)
          .eq(isUuid ? 'id' : 'slug', idOrSlug)
          .maybeSingle();

        // A segunda tentativa só faz sentido quando o valor É um UUID (procurar
        // pelo slug de um UUID é inofensivo). O contrário — procurar `id = <slug>`
        // — devolve 400 (22P02, uuid inválido), e esse erro derrubava a página
        // inteira ANTES da releitura autenticada lá embaixo: o dono de um evento
        // em RASCUNHO levava "Evento não encontrado" ao abrir o link público dele.
        if (!data && !error && isUuid) {
          const fallback = await client
            .from('events')
            .select(select)
            .eq('slug', idOrSlug)
            .maybeSingle();
          data = fallback.data;
          error = fallback.error;
        }
        return { data, error };
      };

      // 1) Leitura pública: client sem sessão, não espera o refresh de token.
      let { data, error } = await lookup(supabasePublic);
      if (error) throw error;

      // 2) Não é link de evento publicado: pode ser a página única de uma lista de alunos
      // (o Balé: um link só para as duas sessões). A página mostra a 1ª sessão
      // com o título da página, e `_pagina` avisa as telas de que é a página.
      // Vem antes da releitura autenticada (que pode esperar o token): o link de
      // uma página nunca é de evento, nem em rascunho (o gatilho de link reserva).
      if (!data && !isUuid) {
        const pagina = await buscarPaginaDaLista(idOrSlug);
        if (pagina) {
          const daPagina = await supabasePublic.from('events').select(select).eq('id', pagina.event_id).maybeSingle();
          if (daPagina.error) throw daPagina.error;
          if (daPagina.data) data = { ...(daPagina.data as any), _pagina: pagina };
        }
      }

      // 3) Não achou? Pode ser evento em RASCUNHO. A política pública de
      // `events` só enxerga status='published'; o dono (producer_id = auth.uid())
      // e o admin só aparecem pelo client AUTENTICADO. Sem esta segunda tentativa,
      // o próprio produtor levava "Evento não encontrado" no painel e na tela de
      // editar de qualquer evento ainda não publicado — inclusive impedindo-o de
      // chegar ao botão de publicar. Quem não tem sessão nem chega aqui, e o RLS
      // segue decidindo o que pode ser lido.
      if (!data) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session) {
          const authed = await lookup(supabase);
          if (authed.error) throw authed.error;
          data = authed.data;
        }
      }

      return data as any;
    },
    enabled: !!idOrSlug,
  });
}

// Colunas que a vitrine pública lê (home e página do produtor).
const SELECT_VITRINE = `
          id, slug, title, description, short_description,
          date, time, end_date, end_time, venue, city, state, address, category, image_url,
          is_hot, status, event_type, fake_scarcity_enabled, fake_scarcity_percentage,
          table_map_id, seat_map_public, is_public, map_snapshot_at, created_at, updated_at,
          event_lots (
            id,
            name,
            price,
            original_price,
            total_quantity,
            sold_quantity,
            reserved_quantity,
            is_active,
            manually_sold_out,
            sales_start_type,
            start_date,
            end_date,
            starts_after_lot_id,
            retirada_publica,
            escondido
          )
        `;

// Evento de poltrona na vitrine (OS-477, 01/12/2026): o cartão não tem lote para
// ler o "a partir de", então lê o menor preço das poltronas que o mapa deixa
// comprar agora (status `available` e preço maior que zero, como o `hold_seats`
// exige). Mesma marca que a página do evento usa para abrir o mapa. Só quem não
// tem lote algum entra: evento de lote (inclusive híbrido) não muda.
function eventoDePoltronaSemLote(e: Event): boolean {
  return e.status === 'published' &&
    (e.event_type === 'mesa' || e.event_type === 'hibrido') &&
    !!e.table_map_id &&
    e.seat_map_public !== false &&
    (e.event_lots || []).filter((l) => !l.escondido).length === 0;
}

type PoltronasDoEvento = { minPrice: number | null; esgotada: boolean } | null;

// Uma leitura pequena por evento de poltrona (costuma ser 0 a 2 na vitrine): uma
// leitura junta de todos poderia passar de 1.000 linhas e cortar poltrona
// disponível, virando "Esgotado" por engano. Falhou? null: o evento fica como
// sempre foi (nunca um "Esgotado" por erro de leitura).
async function lerPoltronasDoEvento(eventId: string): Promise<PoltronasDoEvento> {
  try {
    const [livres, todas] = await Promise.all([
      (supabasePublic.from('event_seats') as any)
        .select('base_price')
        .eq('event_id', eventId)
        .eq('status', 'available')
        .gt('base_price', 0)
        .order('base_price', { ascending: true })
        .limit(1),
      (supabasePublic.from('event_seats') as any)
        .select('id', { count: 'exact', head: true })
        .eq('event_id', eventId),
    ]);
    if (livres.error) throw livres.error;
    if ((livres.data ?? []).length > 0) return { minPrice: Number(livres.data[0].base_price), esgotada: false };
    if (todas.error) throw todas.error;
    // Nenhuma disponível: só é "Esgotado" se o evento tem poltrona cadastrada.
    return (todas.count ?? 0) > 0 ? { minPrice: null, esgotada: true } : null;
  } catch (err) {
    console.warn('[vitrine] preço das poltronas falhou', eventId, err);
    return null;
  }
}

// Põe o preço de poltrona nos eventos da vitrine SEM segurar o resto: a lista dos
// eventos aparece na hora, como sempre, e o cartão de poltrona mostra um traço
// de carregando (`poltrona_pendente`) até a leitura voltar (nunca "R$ 0,00").
export function useVitrineComPoltronas(eventos: Event[] | undefined): Event[] | undefined {
  const candidatos = (eventos ?? []).filter(eventoDePoltronaSemLote);
  const ids = candidatos.map((e) => e.id).sort();
  const { data, isLoading } = useQuery({
    queryKey: ['vitrine-poltronas', ids],
    enabled: ids.length > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const lidas = await Promise.all(ids.map(lerPoltronasDoEvento));
      return Object.fromEntries(ids.map((id, i) => [id, lidas[i]])) as Record<string, PoltronasDoEvento>;
    },
  });
  return useMemo(() => {
    if (!eventos || ids.length === 0) return eventos;
    return eventos.map((e) => {
      if (!ids.includes(e.id)) return e;
      if (!data) return isLoading ? { ...e, poltrona_pendente: true } : e;
      const lida = data[e.id];
      if (!lida) return e;
      return { ...e, poltrona_min_price: lida.minPrice, poltrona_esgotada: lida.esgotada };
    });
  }, [eventos, data, isLoading, ids.join(',')]);
}

export function usePublicEvents() {
  return useQuery({
    queryKey: ['public-events'],
    queryFn: async () => {
      const today = new Date().toISOString().split('T')[0];
      // Leitura pública (home): client sem sessão, não espera o refresh de token.
      // cast `as any`: types.ts é auto-gerado e ainda não conhece `seat_map_public`
      // nem `is_public` — sem ele o TS estoura em "type instantiation excessively deep".
      const { data, error } = await (supabasePublic.from('events') as any)
        .select(SELECT_VITRINE)
        .eq('status', 'published')
        // Evento privado (is_public = false) não entra na vitrine: abre só por link direto.
        .eq('is_public', true)
        .gte('date', today)
        .order('date', { ascending: true });

      if (error) throw error;
      // cast: types.ts é auto-gerado e ainda não tem `seat_map_public`.
      return data as unknown as Event[];
    },
  });
}

// Página pública do produtor (OS-219, 13/10/2026): os eventos de UMA produtora.
// À venda: a mesma regra da home (publicado, público, de hoje em diante).
// Já aconteceram: publicados e públicos com data passada, os 12 mais recentes,
// e quantos são ao todo (vira "N eventos realizados" no topo da página).
export function usePublicEventsDoProdutor(producerProfileId: string | null | undefined) {
  return useQuery({
    queryKey: ['public-events-produtor', producerProfileId],
    enabled: !!producerProfileId,
    queryFn: async () => {
      const today = new Date().toISOString().split('T')[0];
      const [aVenda, passados] = await Promise.all([
        (supabasePublic.from('events') as any)
          .select(SELECT_VITRINE)
          .eq('producer_profile_id', producerProfileId)
          .eq('status', 'published')
          .eq('is_public', true)
          .gte('date', today)
          .order('date', { ascending: true }),
        (supabasePublic.from('events') as any)
          .select('id, slug, title, date, time, venue, city, state, image_url', { count: 'exact' })
          .eq('producer_profile_id', producerProfileId)
          .eq('status', 'published')
          .eq('is_public', true)
          .lt('date', today)
          .order('date', { ascending: false })
          .limit(12),
      ]);

      if (aVenda.error) throw aVenda.error;
      // A lista do passado é enfeite: se falhar, a página segue com o que está à venda.
      return {
        aVenda: (aVenda.data ?? []) as unknown as Event[],
        passados: (passados.error ? [] : passados.data ?? []) as Pick<Event, 'id' | 'slug' | 'title' | 'date' | 'time' | 'venue' | 'city' | 'state' | 'image_url'>[],
        totalRealizados: passados.error ? 0 : (passados.count ?? 0),
      };
    },
  });
}
