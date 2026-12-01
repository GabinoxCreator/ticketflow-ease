import { HandCoins, TrendingUp } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Card, CardContent } from '@/components/ui/card';
import { formatBRL } from '@/lib/painelDoProdutor';
import type { AporteDoProdutor, EventFinance } from '@/hooks/useProducerFinance';

/*
 * Rende Mais e aporte no Financeiro do produtor (OS-418, 30/11/2026).
 *
 * Decisões do Gabriel (ficha OS-418): o Rende Mais é desligado por padrão e só
 * aparece para a produtora que a casa liberou; o produtor vê o Rende Mais de cada
 * evento e o saldo do aporte. Este cartão SÓ MOSTRA: os números chegam prontos do
 * banco (`meu_rende_mais_e_aporte`, pelo `useProducerFinance`), a mesma conta do
 * repasse. Sem Rende Mais e sem aporte, o cartão não aparece.
 *
 * ⚠️ Os textos abaixo são o que o produtor lê: passam pelo Gabriel antes de subir.
 */
export const TEXTOS_DO_RENDE_MAIS_E_APORTE = {
  tituloRendeMais: 'Rende Mais',
  explicaRendeMais:
    'Parte da taxa da plataforma volta para você. Fica com a FestPag até o fim do evento e entra no seu repasse depois dele.',
  segurado: (aPartirDe: string) => `Segurado até o fim do evento. Entra no repasse a partir de ${aPartirDe}.`,
  noRepasse: 'Já está no seu A receber.',
  tituloAporte: 'Aporte',
  linhaAporte: (valor: number, data: string, taxa: number) =>
    `${formatBRL(valor)} em ${data}, com ${String(taxa).replace('.', ',')}% ao mês`,
  doEvento: (titulo: string) => `Descontado de: ${titulo}`,
  jaDescontado: 'Já descontado dos repasses',
  falta: 'Falta, com os juros até hoje',
  quitado: 'Quitado',
  explicaAporte:
    'O aporte é descontado dos seus repasses até zerar. Enquanto houver saldo, o saque é feito pela FestPag.',
};

const T = TEXTOS_DO_RENDE_MAIS_E_APORTE;

const dataBR = (d: string) => {
  const dt = new Date(`${d}T12:00:00`);
  return Number.isNaN(dt.getTime()) ? d : format(dt, 'dd/MM/yyyy', { locale: ptBR });
};

/** O dia seguinte ao último dia do evento: quando o Rende Mais entra no repasse. */
const diaSeguinte = (ymd: string) => {
  const dt = new Date(`${ymd}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return ymd;
  dt.setDate(dt.getDate() + 1);
  return format(dt, 'dd/MM/yyyy', { locale: ptBR });
};

const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Eventos que mostram o Rende Mais: os com percentual ligado que já renderam algo
 * ou que ainda vão acontecer. Hoje a liberação é só por evento (01/12); o filtro fica
 * para quando a liberação por período voltar não encher a lista de evento velho e vazio.
 */
export function eventosComRendeMais(eventos: EventFinance[]): EventFinance[] {
  const hoje = hojeISO();
  return eventos.filter((e) => e.rendeMaisPct > 0 && (e.rendeMais > 0.005 || e.date >= hoje));
}

export function RendeMaisEAporte({
  eventos,
  aportes,
}: {
  eventos: EventFinance[];
  aportes: AporteDoProdutor[];
}) {
  const comRende = eventosComRendeMais(eventos);
  if (comRende.length === 0 && aportes.length === 0) return null;

  return (
    <Card data-testid="rende-mais-e-aporte">
      <CardContent className="p-4 space-y-4">
        {comRende.length > 0 && (
          <section className="space-y-2" data-testid="rende-mais">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary flex-shrink-0" /> {T.tituloRendeMais}
            </h2>
            <p className="text-[11px] text-muted-foreground leading-snug">{T.explicaRendeMais}</p>
            <ul className="divide-y divide-border">
              {comRende.map((e) => (
                <li key={e.id} className="py-2 flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{e.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {dataBR(e.date)} · {String(e.rendeMaisPct).replace('.', ',')}%
                    </div>
                    <div className="text-[11px] text-muted-foreground leading-snug" data-testid="situacao-rende-mais">
                      {e.rendeMaisSegurado > 0.005
                        ? T.segurado(diaSeguinte(e.fimDoEvento ?? e.date))
                        : e.rendeMaisNoAReceber > 0.005
                          ? T.noRepasse
                          : null /* já pago: o valor está em "Já pago", sem frase nova */}
                    </div>
                  </div>
                  <div className="font-semibold tabular-nums flex-shrink-0">{formatBRL(e.rendeMais)}</div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {aportes.length > 0 && (
          <section className="space-y-2" data-testid="aporte">
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <HandCoins className="w-4 h-4 text-primary flex-shrink-0" /> {T.tituloAporte}
            </h2>
            <ul className="divide-y divide-border">
              {aportes.map((a) => (
                <li key={a.id} className="py-2 space-y-1 text-sm">
                  <div className="font-medium break-words">{T.linhaAporte(a.valor, dataBR(a.concedidoEm), a.taxaMensal)}</div>
                  {a.evento && <div className="text-xs text-muted-foreground break-words">{T.doEvento(a.evento)}</div>}
                  <div className="flex justify-between gap-3 text-xs text-muted-foreground">
                    <span>{T.jaDescontado}</span>
                    <span className="tabular-nums">{formatBRL(a.descontado)}</span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground text-xs">{a.saldoHoje > 0.005 ? T.falta : ''}</span>
                    <span className="font-semibold tabular-nums">
                      {a.saldoHoje > 0.005 ? formatBRL(a.saldoHoje) : T.quitado}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-muted-foreground leading-snug">{T.explicaAporte}</p>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
