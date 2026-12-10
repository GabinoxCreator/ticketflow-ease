import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Mail, Phone, User, Calendar, CreditCard, Ticket as TicketIcon, XCircle, Tag, Loader2, Download } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { toast } from 'sonner';
import { Order } from '@/hooks/useEventOrders';
import { useOrderTickets } from '@/hooks/useOrderTickets';
import { CancelManualSaleDialog } from '@/components/producer/CancelManualSaleDialog';
import { CancelPaidOrderDialog } from '@/components/producer/CancelPaidOrderDialog';
import { ReenviarIngressoButton } from '@/components/producer/admin/ReenviarIngressoButton';
import { generateManualSaleTicketsPDF } from '@/utils/manualSaleTicketsPdf';
import { formaDePagamento, situacaoDoIngresso, formatBRL as brl, SITUACAO_DO_PEDIDO } from '@/lib/painelDoProdutor';

interface Props {
  order: Order;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Meta do evento pra montar o PDF dos ingressos deste pedido.
  eventMeta: { title: string; date: string; time: string; venue: string; city: string; state: string };
}

// As situações do pedido moram em painelDoProdutor (um nome por coisa, OS-408).
const STATUS_LABELS = SITUACAO_DO_PEDIDO;

export function OrderDetailDrawer({ order, open, onOpenChange, eventMeta }: Props) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelPaidOpen, setCancelPaidOpen] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const { data: tickets, isLoading: ticketsLoading } = useOrderTickets(order.id, open);
  const hasTickets = !!tickets && tickets.length > 0;

  // PDF dos ingressos DESTE pedido — reusa o mesmo gerador da venda manual/cortesia.
  const handleDownloadPdf = async () => {
    if (!hasTickets) return;
    setPdfLoading(true);
    try {
      await generateManualSaleTicketsPDF(
        tickets!.map((t) => ({
          ticket_code: t.ticket_code,
          lot_name: t.lot?.name ?? 'Ingresso',
          holder_name: t.holder_name,
        })),
        eventMeta,
      );
    } catch (e: any) {
      toast.error('Erro ao gerar PDF: ' + (e?.message ?? e));
    } finally {
      setPdfLoading(false);
    }
  };

  const isManual = order.sale_origin === 'manual';
  const isPaid = order.status === 'paid' || order.status === 'completed';
  const canCancelManual = isManual && isPaid;
  const canCancelOnline = !isManual && isPaid; // cancelamento manual (sem estorno) via producer-cancel-paid-order

  const total = Number(order.total_amount);
  const fee = Number(order.service_fee_amount || 0);
  const discount = Number(order.discount_amount || 0);

  // Valor dos ingressos = a FACE gravada na hora da venda (OS-408 etapa 5, 5.4), lida pela
  // função de sempre (`producer_order_values`, a mesma do "Vendido"). Na rota do Marcel o
  // cartão grava o seu custo (e o juro da parcela) DENTRO do total: a conta antiga
  // "total + desconto − taxa" punha esse custo no valor dos ingressos (Oktoberfest: ingresso
  // de R$ 200 aparecia como R$ 229). Pedido sem face gravada (antigo, manual): a conta antiga,
  // que nessas rotas é a própria face.
  const leFace = order.sale_origin !== 'courtesy';
  const { data: faceDoPedido, isLoading: lendoFace, isError: faceFalhou } = useQuery({
    queryKey: ['face-do-pedido', order.id],
    enabled: open && leFace,
    staleTime: 60_000,
    retry: 1,
    queryFn: async () => {
      const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, a: Record<string, unknown>) => Promise<{ data: { face_amount: number | string | null }[] | null; error: unknown }>;
      const { data, error } = await rpc('producer_order_values', { p_order_ids: [order.id] });
      if (error) throw error;
      const f = data?.[0]?.face_amount;
      return f == null || f === '' || !Number.isFinite(Number(f)) ? null : Number(f);
    },
  });
  // Enquanto a face não chega, "…" no lugar do valor; se a leitura falha, o aviso no lugar do
  // número (nunca o valor da conta antiga, que no cartão leva o custo do cartão junto). Revisão 1.
  const faceIncerta = leFace && (lendoFace || faceFalhou);
  const face = leFace ? faceDoPedido ?? null : null;
  const ingresso = face ?? total + discount - fee;
  // O que sobra entre o total e (ingressos − desconto + taxa) é o custo do cartão (e o juro).
  const custoDoCartao = face != null ? Math.round((total - (face - discount) - fee) * 100) / 100 : 0;

  // Em português, nunca o código do banco ("pix", "card"...) (OS-408).
  const paymentLabel = (isManual ? formaDePagamento(order.manual_payment_method) : formaDePagamento(order.payment_method)) ?? '—';

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full sm:max-w-md overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2 flex-wrap">
              Pedido
              <Badge variant={isPaid ? 'default' : 'outline'} className={isPaid ? 'bg-green-500 hover:bg-green-600' : ''}>
                {STATUS_LABELS[order.status] ?? 'Outra situação'}
              </Badge>
              {isManual && <Badge className="bg-primary/15 text-primary border border-primary/30">Manual</Badge>}
              {order.sale_origin === 'courtesy' && <Badge className="bg-orange-500/15 text-orange-400 border border-orange-500/30">Cortesia</Badge>}
            </SheetTitle>
            <SheetDescription>
              {/* Número do pedido: o mesmo "Pedido #XXXXXXXX" que o comprador vê ao terminar a compra. */}
              <span className="font-mono text-foreground">Pedido #{order.id.slice(0, 8).toUpperCase()}</span>
              {' · '}
              {format(new Date(order.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
            </SheetDescription>
          </SheetHeader>

          <div className="mt-6 space-y-6">
            {/* Cliente */}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cliente</h3>
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2"><User className="h-4 w-4 text-muted-foreground" /> {order.customer_name}</div>
                <div className="flex items-center gap-2 min-w-0"><Mail className="h-4 w-4 text-muted-foreground flex-shrink-0" /> <span className="truncate">{order.customer_email}</span></div>
                {order.customer_phone && (
                  <div className="flex items-center gap-2"><Phone className="h-4 w-4 text-muted-foreground" /> {order.customer_phone}</div>
                )}
              </div>
            </section>

            {/* Pagamento */}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pagamento</h3>
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2"><CreditCard className="h-4 w-4 text-muted-foreground" /> {paymentLabel}</div>
                <div className="flex items-center gap-2"><Calendar className="h-4 w-4 text-muted-foreground" /> Origem: {order.sale_origin === 'manual' ? 'Venda manual' : order.sale_origin === 'courtesy' ? 'Cortesia' : 'Online'}</div>
                {isManual && order.manual_payment_note && (
                  <p className="text-xs text-muted-foreground break-words">Nota: {order.manual_payment_note}</p>
                )}
              </div>
            </section>

            {/* Itens */}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ingressos</h3>
              {ticketsLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>
              ) : !tickets || tickets.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum ingresso vinculado.</p>
              ) : (
                <ul className="space-y-1.5">
                  {tickets.map((t) => (
                    <li key={t.id} className="flex items-start justify-between gap-3 text-sm rounded-lg border bg-card/50 px-3 py-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5"><TicketIcon className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" /> <span className="font-medium truncate">{t.lot?.name ?? 'Lote'}</span></div>
                        <p className="text-xs text-muted-foreground truncate">{t.holder_name}{t.seat_label ? ` · ${t.seat_label}` : ''}</p>
                      </div>
                      {t.status !== 'valid' && (
                        <Badge variant="outline" className="text-[10px]">{situacaoDoIngresso(t.status)}</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Bloco financeiro — taxa aparece SÓ aqui, dentro do card do pedido.
                OS-408 etapa 5 (5.4): as quatro linhas sempre, com os nomes da régua, só com o
                que o pedido guarda (valor, desconto, taxa e total). */}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Financeiro deste pedido</h3>
              <div className="space-y-1.5 text-sm rounded-lg border bg-card/50 p-3">
                <div className="flex justify-between"><span className="text-muted-foreground">Valor dos ingressos</span><span data-testid="valor-dos-ingressos">{faceIncerta ? (lendoFace ? '…' : '—') : brl(ingresso)}</span></div>
                {faceFalhou && (
                  <p className="text-xs text-destructive">Não deu para ler o valor dos ingressos. Confira a internet e tente de novo.</p>
                )}
                <div className={`flex justify-between ${discount > 0 ? 'text-emerald-500' : ''}`}>
                  <span className={`flex items-center gap-1 ${discount > 0 ? '' : 'text-muted-foreground'}`}><Tag className="h-3.5 w-3.5" />Desconto{order.event_coupons?.code ? ` (${order.event_coupons.code})` : ''}</span>
                  <span>{discount > 0 ? `−${brl(discount)}` : brl(0)}</span>
                </div>
                <div className="flex justify-between"><span className="text-muted-foreground">Taxa do comprador</span><span>{brl(fee)}</span></div>
                {!faceIncerta && custoDoCartao > 0.004 && (
                  <div className="flex justify-between"><span className="text-muted-foreground">Custo do cartão</span><span>{brl(custoDoCartao)}</span></div>
                )}
                <div className="flex justify-between font-semibold border-t pt-1.5 mt-1.5"><span>Total pago</span><span>{brl(total)}</span></div>
              </div>
            </section>

            {/* Baixar PDF dos ingressos deste pedido (só quando há ticket) */}
            {hasTickets && (
              <Button
                variant="outline"
                onClick={handleDownloadPdf}
                disabled={pdfLoading}
                className="w-full rounded-lg"
              >
                {pdfLoading
                  ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Gerando PDF…</>
                  : <><Download className="h-4 w-4 mr-1.5" /> Baixar ingressos (PDF)</>}
              </Button>
            )}

            {/* Reenviar o e-mail do ingresso (OS-498): só admin da casa, pedido pago com ingresso. */}
            {order.status === 'paid' && hasTickets && (
              <ReenviarIngressoButton orderId={order.id} emailDoPedido={order.customer_email} />
            )}

            {/* Cancelamento */}
            {(canCancelManual || canCancelOnline) && (
              <section className="pt-2">
                <Button
                  variant="outline"
                  onClick={() => (canCancelManual ? setCancelOpen(true) : setCancelPaidOpen(true))}
                  className="w-full rounded-lg border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <XCircle className="h-4 w-4 mr-1.5" /> Cancelar pedido
                </Button>
                {canCancelOnline && (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Não estorna: o reembolso é feito manualmente no painel do Mercado Pago.
                  </p>
                )}
              </section>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {canCancelManual && (
        <CancelManualSaleDialog
          orderId={order.id}
          eventId={order.event_id}
          open={cancelOpen}
          onOpenChange={(o) => { setCancelOpen(o); if (!o) onOpenChange(false); }}
        />
      )}

      {canCancelOnline && (
        <CancelPaidOrderDialog
          orderId={order.id}
          eventId={order.event_id}
          open={cancelPaidOpen}
          onOpenChange={setCancelPaidOpen}
          onCancelled={() => onOpenChange(false)}
        />
      )}
    </>
  );
}
