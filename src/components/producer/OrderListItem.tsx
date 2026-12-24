import { Mail, Phone, Receipt, Gift, AlertTriangle, Tag, ChevronRight, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Order } from '@/hooks/useEventOrders';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { formaDePagamento, formatBRL, SITUACAO_DO_PEDIDO } from '@/lib/painelDoProdutor';

/** Como o pedido estava quando o pagamento chegou, no meio da frase (o banco guarda 'expired'). */
const COMO_ESTAVA: Record<string, string> = {
  expired: 'vencido',
  failed: 'recusado',
  cancelled: 'cancelado',
  pending: 'pendente',
};

interface OrderListItemProps {
  order: Order;
  // O drawer NÃO vive mais aqui dentro (evita o clique de fechar borbulhar até o
  // onClick do item e reabrir). A lista controla o drawer; o item só sinaliza a seleção.
  onSelect: (order: Order) => void;
  onUpdateStatus?: (orderId: string, status: Order['status']) => void;
  /** Aba "Não concluídos": a mesma pessoa tem pedido pago neste evento. */
  boughtLater?: boolean;
}

export function OrderListItem({ order, onSelect, boughtLater }: OrderListItemProps) {
  const isManual = order.sale_origin === 'manual';
  const isCourtesy = order.sale_origin === 'courtesy';

  const getStatusBadge = () => {
    switch (order.status) {
      case 'paid':
      case 'completed':
        return <Badge className="bg-green-500 hover:bg-green-600">Pago</Badge>;
      case 'pending':
        return <Badge className="bg-yellow-500 hover:bg-yellow-600">Pendente</Badge>;
      case 'cancelled':
        return <Badge variant="destructive">Cancelado</Badge>;
      case 'refunded':
        return <Badge variant="outline">Reembolsado</Badge>;
      case 'failed':
        return <Badge variant="outline" className="border-muted-foreground/40 text-muted-foreground">{SITUACAO_DO_PEDIDO.failed}</Badge>;
      case 'expired':
        return <Badge variant="outline" className="border-muted-foreground/40 text-muted-foreground">{SITUACAO_DO_PEDIDO.expired}</Badge>;
      case 'charged_back':
        return <Badge variant="outline" className="border-orange-500/40 text-orange-500">{SITUACAO_DO_PEDIDO.charged_back}</Badge>;
      default:
        return null;
    }
  };

  // Forma de pagamento em português (OS-408): o banco guarda "pix", "card", "cash"...
  const paymentLabel = formaDePagamento(order.manual_payment_method);
  const formaOnline = formaDePagamento(order.payment_method);

  const discountAmount = Number(order.discount_amount || 0);
  const couponCode = order.event_coupons?.code;
  const hasDiscount = discountAmount > 0;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(order)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(order); } }}
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4 rounded-lg border bg-card hover:bg-card/80 transition-colors cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <h4 className="font-medium">{order.customer_name}</h4>
          {getStatusBadge()}
          {boughtLater && (
            <Badge className="bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/20">
              <CheckCircle2 className="h-3 w-3 mr-1" /> Comprou depois
            </Badge>
          )}
          {isManual && (
            <Badge className="bg-primary/15 text-primary border border-primary/30 hover:bg-primary/20">
              <Receipt className="h-3 w-3 mr-1" /> Manual
            </Badge>
          )}
          {isCourtesy && (
            <Badge className="bg-orange-500/15 text-orange-400 border border-orange-500/30 hover:bg-orange-500/20">
              <Gift className="h-3 w-3 mr-1" /> Cortesia
            </Badge>
          )}
          {order.review_status && (
            <TooltipProvider delayDuration={150}>
              <Tooltip>
                {/* O span é a âncora da dica: o Badge não repassa a referência, e sem ela a
                    explicação abria fora da tela e ninguém a via (OS-551). */}
                <TooltipTrigger asChild>
                  <span className="inline-flex cursor-help">
                    <Badge className="bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/40 hover:bg-red-500/25">
                      <AlertTriangle className="h-3 w-3 mr-1" /> Revisar pagamento
                    </Badge>
                  </span>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs text-xs leading-relaxed">
                  {order.review_status === 'partial_delivery' ? (
                    <>
                      <strong className="text-red-600 dark:text-red-400">Entrega parcial.</strong> Pagamento confirmado, mas só{' '}
                      {order.review_reason?.delivered ?? '?'} de {order.review_reason?.expected ?? '?'} assentos foram entregues. Fale com a FestPag para devolver a diferença ou entregar o que faltou.
                    </>
                  ) : order.review_reason?.flavor === 'c_conferencia' ? (
                    // O produtor não recebe este pedido (regra de SELECT): ninguém sabe ainda se foi pago.
                    <>
                      <strong className="text-red-600 dark:text-red-400">Só a casa vê.</strong> Em {order.review_reason?.motivo ?? 'conferência: pagamento não confirmado'}.
                    </>
                  ) : (
                    <>
                      <strong className="text-red-600 dark:text-red-400">Pago sem entrega.</strong> O pagamento foi confirmado, mas o pedido já estava {COMO_ESTAVA[order.review_reason?.order_status ?? ''] ?? 'encerrado'} quando a confirmação chegou — nenhum ingresso foi entregue. Fale com a FestPag para devolver o valor ou entregar o ingresso.
                    </>
                  )}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <div className="flex items-center gap-1 min-w-0">
            <Mail className="h-3 w-3 flex-shrink-0" />
            <span className="truncate">{order.customer_email}</span>
          </div>
          {order.customer_phone && (
            <div className="flex items-center gap-1">
              <Phone className="h-3 w-3" />
              {order.customer_phone}
            </div>
          )}
          <span>
            {format(new Date(order.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
          </span>
        </div>

        {hasDiscount && (
          <div className="mt-1.5">
            <Badge className="bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 hover:bg-emerald-500/20 font-normal">
              <Tag className="h-3 w-3 mr-1" />
              {couponCode ? `Cupom ${couponCode} · ` : 'Desconto '}
              −{formatBRL(discountAmount)}
            </Badge>
          </div>
        )}

        {isManual && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {paymentLabel && (
              <span><strong className="text-foreground/80">Pagamento:</strong> {paymentLabel}</span>
            )}
            <span>
              <strong className="text-foreground/80">Taxa aplicada:</strong>{' '}
              {order.manual_fee_applied ? 'Sim' : 'Não'}
            </span>
            {order.manual_payment_note && (
              <span className="basis-full break-words">
                <strong className="text-foreground/80">Nota:</strong> {order.manual_payment_note}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3 sm:gap-4 justify-between sm:justify-end">
        <div className="text-right">
          <p className="font-semibold">
            {formatBRL(order.total_amount)}
          </p>
          {!isManual && !isCourtesy && formaOnline && (
            <p className="text-xs text-muted-foreground">{formaOnline}</p>
          )}
        </div>
        <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
      </div>
    </div>
  );
}
