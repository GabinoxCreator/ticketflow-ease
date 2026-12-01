// Do evento do banco para o cartão da vitrine (EventCard).
// Saiu da home em 13/10/2026 (OS-219) para a página do produtor mostrar o
// cartão igual, com o mesmo "a partir de".
import type { Event } from '@/hooks/useEvents';
import type { EventCategory, EventData } from '@/data/mockEvents';
import { isLotEnded, isLotOpenForSale, type LotForAvailability } from '@/lib/lot-availability';

export function eventoParaCard(event: Event): EventData {
  // Lote escondido (OS-405) não existe para a vitrine: nem preço, nem contagem.
  const lots = (event.event_lots || []).filter((lot: any) => !lot.escondido);
  // "A partir de" sai dos lotes à venda agora, com a mesma regra da página do
  // evento: lote com data de fim vencida não anuncia preço. Se nenhum abriu
  // ainda (o 1º lote abre amanhã), mostra o preço do que vai abrir, nunca o de
  // lote já encerrado.
  const abertos = lots.filter((lot: any) => isLotOpenForSale(lot, lots as LotForAvailability[]));
  const activeLots = abertos.length > 0
    ? abertos
    // O lote de retirada gratuita (OS-313/OS-356) nunca anuncia preço: sem esta
    // trava, o evento só com ele mostraria "a partir de R$ 0,00".
    : lots.filter((lot: any) => lot.is_active && !lot.retirada_publica && !isLotEnded(lot));
  const prices = activeLots.map((lot: any) => lot.price);
  // Evento de poltrona (OS-477): sem lote, o "a partir de" é o menor preço de
  // poltrona que dá para comprar agora (lido na vitrine, `poltrona_min_price`);
  // sem nenhuma, "Esgotado". Evento com lote nunca entra aqui.
  const dePoltrona = lots.length === 0 && typeof event.poltrona_min_price === 'number';
  const esgotado = lots.length === 0 && event.poltrona_esgotada === true;
  const minPrice = dePoltrona
    ? event.poltrona_min_price as number
    : prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = dePoltrona
    ? event.poltrona_min_price as number
    : prices.length > 0 ? Math.max(...prices) : 0;
  // Gratuito (OS-366, 03/11/2026): nenhum lote pago vivo (aberto ou a abrir,
  // não encerrado) e ao menos um lote vivo de R$ 0. O cartão diz "Ingresso
  // gratuito" em vez de "a partir de R$ 0,00". Evento sem lote vivo nenhum não
  // é gratuito: segue como antes.
  const vivos = lots.filter((lot: any) => lot.is_active && !isLotEnded(lot));
  const gratuito = vivos.length > 0 && !vivos.some((lot: any) => lot.price > 0);
  const totalTickets = lots.reduce((acc: number, lot: any) => acc + lot.total_quantity, 0);
  const soldTickets = lots.reduce((acc: number, lot: any) => acc + lot.sold_quantity, 0);

  return {
    id: event.id,
    slug: event.slug ?? null,
    title: event.title,
    description: event.description || '',
    shortDescription: event.short_description || '',
    date: event.date,
    time: event.time,
    venue: event.venue,
    city: event.city,
    state: event.state,
    address: event.address || '',
    category: event.category as EventCategory,
    imageUrl: event.image_url || 'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=800',
    minPrice,
    maxPrice,
    gratuito,
    esgotado,
    precoPendente: lots.length === 0 && event.poltrona_pendente === true,
    totalTickets,
    soldTickets,
    isHot: event.is_hot || false,
    organizer: 'Produtor',
    lots: lots.map((lot: any) => ({
      id: lot.id,
      name: lot.name,
      price: lot.price,
      originalPrice: lot.original_price,
      available: lot.total_quantity - lot.sold_quantity - (lot.reserved_quantity || 0),
      total: lot.total_quantity,
      startDate: '',
      endDate: '',
    })),
  };
}
