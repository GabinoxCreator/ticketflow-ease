import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, ChevronDown, IdCard, Loader2, RefreshCw, ScanFace, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import FacialCaptureFullscreen from '@/components/auth/FacialCaptureFullscreen';
import { FacialDepoisDoAceite } from '@/components/tickets/FacialDepoisDoAceite';
import { TEXTOS_FACIAL as T } from '@/components/conta/textos';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { validateCPF } from '@/utils/cpfValidator';
import { cn } from '@/lib/utils';

/*
 * Bloco "Minha facial" da Minha Conta (OS-482, 03/12/2026).
 *
 * Três estados, lidos do perfil (o `select('*')` do AuthContext já traz os campos
 * `facial_*`): sem facial (convite), sem facial e sem CPF (pede o CPF primeiro: é
 * pelo CPF da conta que a portaria liga a facial ao ingresso) e com facial (data,
 * Refazer, Apagar).
 *
 * Nada aqui grava no perfil pelo navegador (o gatilho `trg_perfil_guarda_identidade`
 * não deixa): cadastrar e refazer vão pela `facial-enroll`, apagar pela
 * `facial-apagar-minha`. Depois de cada uma, `refreshProfile` relê o estado.
 *
 * - Cadastrar reaproveita o caminho do aceite de ingresso (`FacialDepoisDoAceite`,
 *   OS-372): idade conferida com o CPF antes da câmera, convite com a autorização,
 *   câmera. Só começa sem o "Ingresso é seu!".
 * - Refazer: a autorização é marcada de novo, a câmera manda a foto SEM finalidade
 *   (`manterFinalidade`), então a marca de entrada/pagamento fica como estava.
 * - Apagar: só no site (decisão do Gabriel de 03/12/2026, "Não apagar na carteira
 *   pelo perfil"; na carteira, pelo app dela). Conta e ingressos ficam; a cópia do
 *   parceiro da portaria é por pedido ao suporte (02/12).
 * - Conta de empresa (CNPJ, 14 dígitos no campo do CPF): o bloco não aparece, porque
 *   facial é de pessoa e o campo já vem travado.
 */

type PerfilComFacial = {
  cpf?: string | null;
  facial_photo_path?: string | null;
  facial_consent_at?: string | null;
};

type Tela = 'nenhuma' | 'cadastrar' | 'refazer-autorizar' | 'refazer-camera';

const dataBR = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** Camada de tela inteira, acima do topo do site (z-50). A câmera fica acima dela (z-[100]). */
function TelaCheia({ children }: { children: React.ReactNode }) {
  return createPortal(
    <div className="pointer-events-auto fixed inset-0 z-[60] overflow-y-auto bg-background" data-tela="minha-facial">
      {children}
    </div>,
    document.body,
  );
}

export function MinhaFacial() {
  const { profile, refreshProfile } = useAuth();
  const p = (profile ?? {}) as PerfilComFacial;
  const temFacial = !!p.facial_photo_path && !!p.facial_consent_at;
  const cpf = (p.cpf ?? '').replace(/\D/g, '');
  const temCpf = cpf.length === 11 && validateCPF(cpf);
  const contaDeEmpresa = cpf.length === 14;

  const [tela, setTela] = useState<Tela>('nenhuma');
  const [autorizou, setAutorizou] = useState(false);
  const [apagarAberto, setApagarAberto] = useState(false);
  const [apagando, setApagando] = useState(false);

  const fechar = async () => {
    setTela('nenhuma');
    setAutorizou(false);
    try { await refreshProfile(); } catch { /* a tela relê na próxima visita */ }
  };

  const apagar = async () => {
    setApagando(true);
    try {
      const { data, error } = await supabase.functions.invoke('facial-apagar-minha', { body: {} });
      if (error || (data as { ok?: boolean } | null)?.ok !== true) throw error ?? new Error('falha');
      toast.success(T.apagarFeito);
      setApagarAberto(false);
      try { await refreshProfile(); } catch { /* o aviso já saiu */ }
    } catch {
      toast.error(T.apagarErro, { duration: 10000 });
    } finally {
      setApagando(false);
    }
  };

  if (contaDeEmpresa && !temFacial) return null;

  return (
    <>
      <Card className="border-border/50 bg-card/60 backdrop-blur-xl hover:border-primary/30 transition-colors duration-300" data-bloco="minha-facial">
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center border border-primary/20 shrink-0">
              <ScanFace className="w-5 h-5 text-primary" />
            </div>
            <div className="min-w-0 flex-1">
              <CardTitle className="text-lg">{T.titulo}</CardTitle>
              <CardDescription className="text-xs">{T.subtitulo}</CardDescription>
            </div>
            {temFacial && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {T.ativaSelo}
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {temFacial ? (
            <div className="space-y-4" data-estado="com-facial">
              <div className="rounded-xl bg-secondary/30 border border-border/50 p-4 space-y-1">
                <p className="text-sm font-medium text-foreground">{T.ativaDesde(dataBR(p.facial_consent_at!))}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{T.ativaTexto}</p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                {/* Facial ativa é confirmação, não pedido de ação: botões leves (o gradiente fica no "Cadastrar"). */}
                <Button variant="outline" className="w-full sm:flex-1" onClick={() => setTela('refazer-autorizar')}>
                  <RefreshCw className="w-4 h-4 mr-2" />
                  {T.refazerBotao}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full sm:w-auto self-center text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setApagarAberto(true)}
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  {T.apagarBotao}
                </Button>
              </div>
            </div>
          ) : temCpf ? (
            <div className="space-y-4" data-estado="sem-facial">
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">{T.semTitulo}</p>
                <p className="text-sm text-muted-foreground leading-relaxed">{T.semTexto}</p>
              </div>
              <Button variant="gradient" className="w-full sm:w-auto" onClick={() => setTela('cadastrar')}>
                <ScanFace className="w-4 h-4 mr-2" />
                {T.semBotao}
              </Button>
            </div>
          ) : (
            <div className="space-y-3" data-estado="sem-cpf">
              <p className="text-sm font-medium text-foreground">{T.semTitulo}</p>
              {/* A caixa leva até o campo do CPF, em Dados pessoais. */}
              <a
                href="#dados-pessoais"
                className="flex items-start gap-2.5 rounded-xl bg-secondary/30 border border-border/50 p-4 hover:border-primary/40 transition-colors"
              >
                <IdCard className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span className="text-sm text-muted-foreground leading-relaxed">{T.semCpfTexto}</span>
                <ChevronDown className="w-4 h-4 text-primary shrink-0 mt-0.5 ml-auto" />
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cadastrar: o mesmo caminho do aceite de ingresso, sem a oferta. */}
      {tela === 'cadastrar' && (
        <TelaCheia>
          <FacialDepoisDoAceite cpf={cpf} semOferta origem="conta" rotuloFim={T.voltarParaConta} onFim={fechar} />
        </TelaCheia>
      )}

      {/* Refazer, passo 1: a autorização marcada de novo. */}
      {tela === 'refazer-autorizar' && (
        <TelaCheia>
          <div className="min-h-full px-4 py-10">
            <div className="max-w-md mx-auto space-y-6" data-passo="refazer-autorizar">
              <div className="flex justify-end">
                <button
                  type="button"
                  aria-label={T.refazerCancelar}
                  onClick={fechar}
                  className="rounded-full p-2 text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-3 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-pink-500 text-primary-foreground">
                  <RefreshCw className="h-8 w-8" />
                </div>
                <h1 className="font-display text-xl font-bold tracking-tight">{T.refazerTitulo}</h1>
                <p className="text-sm text-muted-foreground leading-relaxed">{T.refazerTexto}</p>
              </div>

              {/* Mesmo desenho da caixa do convite (FacialInviteModal). */}
              <label
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-lg p-3 transition-colors',
                  autorizou ? 'border-primary bg-primary/5' : 'border-border',
                )}
                style={{ borderWidth: '0.5px', borderStyle: 'solid' }}
              >
                <input
                  type="checkbox"
                  checked={autorizou}
                  onChange={(e) => setAutorizou(e.target.checked)}
                  className="sr-only peer"
                />
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-[5px] transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
                    autorizou ? 'bg-primary border-primary' : 'bg-transparent border-foreground/40',
                  )}
                  style={{ borderWidth: '1.5px', borderStyle: 'solid' }}
                  aria-hidden="true"
                >
                  {autorizou && <Check className="h-3.5 w-3.5 text-primary-foreground" strokeWidth={3} />}
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">
                  {T.refazerAutorizo}{' '}
                  <a
                    href="/privacidade#reconhecimento-facial"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline underline-offset-[3px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Política de Privacidade
                  </a>
                  .
                </span>
              </label>

              <div className="space-y-3">
                <Button
                  type="button"
                  variant={autorizou ? 'hero' : 'secondary'}
                  size="lg"
                  className={autorizou ? 'w-full gap-2' : 'w-full gap-2 bg-muted text-muted-foreground/60 disabled:opacity-100'}
                  disabled={!autorizou}
                  onClick={() => setTela('refazer-camera')}
                >
                  <ScanFace className="h-4 w-4" />
                  {T.refazerContinuar}
                </Button>
                <Button type="button" variant="ghost" size="lg" className="w-full" onClick={fechar}>
                  {T.refazerCancelar}
                </Button>
              </div>
            </div>
          </div>
        </TelaCheia>
      )}

      {/* Refazer, passo 2: a câmera de sempre, mandando a foto sem mudar a finalidade. */}
      {tela === 'refazer-camera' && (
        <FacialCaptureFullscreen
          manterFinalidade
          onDone={() => {
            toast.success(T.refazerFeito);
            void fechar();
          }}
          onSkip={fechar}
        />
      )}

      <Dialog open={apagarAberto} onOpenChange={(o) => !apagando && setApagarAberto(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{T.apagarTitulo}</DialogTitle>
            <DialogDescription className="sr-only">{T.apagarItens[0]}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4" data-janela="apagar-facial">
            <ul className="space-y-2">
              {T.apagarItens.map((item) => (
                <li key={item} className="flex gap-2 text-sm text-muted-foreground leading-relaxed">
                  <span className="mt-2 h-1.5 w-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground leading-relaxed rounded-lg bg-secondary/40 p-3">
              {T.apagarParceiro}{' '}
              <a href={`mailto:${T.apagarEmail}`} className="text-primary underline underline-offset-[3px]">
                {T.apagarEmail}
              </a>
              .
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button variant="outline" onClick={() => setApagarAberto(false)} disabled={apagando}>
                {T.apagarCancelar}
              </Button>
              <Button
                variant="outline"
                className="text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                onClick={apagar}
                disabled={apagando}
              >
                {apagando ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Trash2 className="w-4 h-4 mr-2" />}
                {apagando ? T.apagando : T.apagarConfirmar}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
