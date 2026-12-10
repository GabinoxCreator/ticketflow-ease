// OS-498 · Reenviar o e-mail do ingresso de um pedido que já existe. Só admin da casa
// (o servidor confere de novo). Manda o mesmo e-mail da confirmação; o e-mail digitado
// vale SÓ para este envio, o do pedido não muda (decisão do Gabriel, 10/12/2026).
import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

const MENSAGEM: Record<string, string> = {
  email_invalid: 'Esse e-mail não parece certo. Confira e tente de novo.',
  order_not_paid: 'Só dá para reenviar o ingresso de pedido pago.',
  order_not_found: 'Não achei este pedido.',
  too_soon: 'Este pedido acabou de ser reenviado. Espere 1 minuto antes de mandar de novo.',
  no_tickets_to_send: 'Este pedido não tem ingresso para reenviar (cancelado ou transferido).',
  no_recipient: 'Este pedido não tem e-mail. Digite um e-mail para mandar.',
  forbidden: 'Só a equipe FestPag pode reenviar o ingresso.',
  not_admin: 'Só a equipe FestPag pode reenviar o ingresso.',
};

export function ReenviarIngressoButton({ orderId, emailDoPedido }: { orderId: string; emailDoPedido: string | null }) {
  const { userRole } = useAuth();
  const [aberto, setAberto] = useState(false);
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);

  if (userRole !== 'admin') return null;

  const semEmailDoPedido = !emailDoPedido || /@sem-email\.festpag\.digital$/i.test(emailDoPedido);
  const digitado = email.trim().toLowerCase();
  const destino = digitado || (semEmailDoPedido ? '' : emailDoPedido);

  const abrir = () => { setEmail(''); setAberto(true); };

  const enviar = async () => {
    if (!destino) { toast.error(MENSAGEM.no_recipient); return; }
    setEnviando(true);
    try {
      let { data, error } = await supabase.functions.invoke('admin-resend-order-email', {
        body: { order_id: orderId, email: digitado || null },
      });
      // Resposta fora de 2xx (401, 403, 500) chega como `error`; o corpo com o código
      // vem no `context` (a Response).
      let corpo = data;
      if (error) {
        const ctx = (error as { context?: { json?: () => Promise<unknown> } }).context;
        corpo = ctx?.json ? await ctx.json().catch(() => null) : null;
      }
      if (!corpo?.ok) {
        toast.error(MENSAGEM[corpo?.code] ?? 'Não deu para reenviar agora. Tente de novo em instantes.');
        return;
      }
      data = corpo;
      toast.success(`Ingresso reenviado para ${data.para}`);
      setAberto(false);
    } catch {
      toast.error('Não deu para reenviar agora. Tente de novo em instantes.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={abrir} className="w-full rounded-lg">
        <Send className="h-4 w-4 mr-1.5" /> Reenviar ingresso por e-mail
      </Button>

      <Dialog open={aberto} onOpenChange={(o) => !enviando && setAberto(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reenviar ingresso</DialogTitle>
            <DialogDescription>
              Vai o mesmo e-mail da confirmação, com o QR de cada ingresso. Nenhum pedido novo é criado.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="text-sm">
              <span className="text-muted-foreground">E-mail do pedido: </span>
              <span className="break-all">{semEmailDoPedido ? 'sem e-mail' : emailDoPedido}</span>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reenvio-email">Mandar para outro e-mail (opcional)</Label>
              <Input
                id="reenvio-email"
                type="email"
                inputMode="email"
                autoComplete="off"
                placeholder={semEmailDoPedido ? 'nome@exemplo.com' : 'deixe vazio para o e-mail do pedido'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Vale só para este envio. O e-mail do pedido não muda.
              </p>
            </div>
            <div className="rounded-lg border bg-card/50 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Vai para: </span>
              <strong className="break-all">{destino || 'digite um e-mail'}</strong>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)} disabled={enviando}>Cancelar</Button>
            <Button onClick={enviar} disabled={enviando || !destino}>
              {enviando ? <><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Enviando…</> : 'Reenviar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
