import { ArrowUpRight, Banknote, DollarSign, Equal, Hand, Receipt } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatBRL } from '@/lib/painelDoProdutor';

/*
 * A régua do dinheiro do painel do produtor (OS-408, 09/11/2026).
 *
 * As cinco palavras aprovadas pelo Gabriel, sempre nesta ordem, em toda tela de
 * dinheiro: Vendido · Taxa do comprador · Recebido direto por você · A receber da
 * FestPag · Já pago. Antes eram quatro nomes para "receita" ("Receita Total",
 * "Vendas Totais", "Receita Líquida", "Balanço Disponível"...).
 *
 * Este componente SÓ MOSTRA. Os números chegam prontos de quem chama, saídos de
 * `useProducerFinance` (a mesma conta do pedido de repasse no banco). Nenhuma conta
 * mora aqui. "A receber da FestPag" é o que ainda falta pagar (decisão do Gabriel
 * em 09/11: "Só o que falta"), por isso vem sempre junto de "Já pago".
 *
 * Taxa absorvida (OS-431, 15/11/2026, depois da OS-426 de 13/11): nos lotes "Sem
 * taxa" o produtor paga a taxa de serviço, e `order_producer_value` já a desconta
 * (face × percentual do evento, antes do cupom). Por isso "Vendido" chega aqui SEM
 * ela, e a diferença entre o que o comprador pagou e "Vendido + Taxa do comprador"
 * (o `juro`, que vem de `interest`) passou a ter duas partes: o custo do cartão e
 * essa taxa. A régua não separa as duas porque o banco não devolve a taxa absorvida
 * ao painel; separar aqui seria refazer a conta do repasse no navegador.
 *
 * Taxa do dinheiro (OS-416, 16/11/2026): numa venda em dinheiro na maquininha o
 * produtor fica com tudo o que o comprador pagou, inclusive a parte que é da FestPag (no lote normal,
 * a taxa do comprador, OS-412; no lote "Sem taxa", a taxa paga por ele, OS-426). Essa
 * taxa entra em "Recebido direto por você" (o que ele tem na mão) e sai de "A receber
 * da FestPag". Assim a conta de baixo continua fechando sem linha nova. Quando ela
 * passa do que a FestPag ainda tinha a transferir, "A receber" fica negativo e a
 * frase diz quanto ele deve (decisão do Gabriel de 16/11, "Mostrar aos dois"). As
 * frases só aparecem quando houve taxa no dinheiro e moram juntas em
 * `FRASES_DA_TAXA_DO_DINHEIRO`.
 *
 * A CONTA DE CIMA PARA BAIXO (OS-499, 10/12/2026, caixinha do Gabriel "Igual, sem o
 * bloco do comprador"). Ele abriu o Financeiro do Fogo & Fumaça e achou tudo errado: a
 * taxa embutida (R$ 5.661,60, retida pela FestPag nos lotes "Sem taxa") não aparecia,
 * escondida num "fica fora da sua conta" junto com o juro do cartão, e o "Vendido"
 * somava o dinheiro e a venda manual que o produtor recebeu direto. Agora a régua é a
 * conta do repasse, na ordem: Vendas pela FestPag − Taxa FestPag embutida = Seu valor;
 * Já pago e A receber da FestPag. O "Recebido direto por você" vai À PARTE, fora da
 * conta. A taxa paga por quem compra e o juro do cartão saíram da régua (decisão dele:
 * não mexem no dinheiro do produtor). Os números vêm prontos de `useProducerFinance`; a
 * taxa embutida vem do banco (`producer_order_fee_split`), nunca da conta do navegador.
 */

/**
 * As frases da taxa do dinheiro (OS-416), todas aprovadas pelo Gabriel em 16/11/2026:
 * A e B ("Aprovar as duas", com "taxa das vendas em dinheiro" pelo "Trocar nas duas",
 * porque no lote "Sem taxa" quem paga a taxa é o produtor), a frase da dívida
 * ("Número negativo + frase") e, quando a dívida passa da taxa do dinheiro (parte dela
 * vem de outra coisa, como reembolso depois do repasse), a que separa ("Frase que
 * separa"). "Taxa das vendas em dinheiro" é só a da maquininha ("Só a maquininha").
 */
const FRASES_DA_TAXA_DO_DINHEIRO = {
  recebidoDireto: (taxa: number) =>
    ` Inclui ${formatBRL(taxa)} de taxa das vendas em dinheiro, que é da FestPag e sai do que você tem a receber.`,
  aReceber: (taxa: number) =>
    ` Já descontamos aqui os ${formatBRL(taxa)} de taxa das vendas em dinheiro, que ficou com você.`,
  /**
   * No lugar da frase inteira do "A receber" quando ele dá negativo. Dívida até a
   * taxa do dinheiro: ela é a causa. Dívida maior: a frase diz que é só uma parte.
   */
  divida: (deve: number, taxa: number) =>
    deve <= taxa + 0.005
      ? `Você deve ${formatBRL(deve)} à FestPag. A taxa das vendas em dinheiro (${formatBRL(taxa)}) ficou com você e passou do que ainda tínhamos para transferir.`
      : `Você deve ${formatBRL(deve)} à FestPag. Parte disso é a taxa das vendas em dinheiro (${formatBRL(taxa)}), que ficou com você.`,
};

/**
 * As frases do Rende Mais e do aporte na régua (OS-418). Só aparecem quando há
 * Rende Mais ou aporte descontado; sem eles a régua é a de sempre. ⚠️ Texto que o
 * produtor lê: passa pelo Gabriel antes de subir (ficha OS-418, decisão 4).
 */
export const FRASES_DO_RENDE_MAIS_NA_REGUA = {
  rendeMais: (valor: number) => ` Inclui ${formatBRL(valor)} do Rende Mais.`,
  segurado: (valor: number) => ` Mais ${formatBRL(valor)} do Rende Mais entram depois do fim do evento.`,
  aporte: (valor: number) => ` Já descontamos ${formatBRL(valor)} do aporte.`,
  conta: (comRende: boolean, comAporte: boolean, comTaxaDoDinheiro = false) =>
    'A receber da FestPag = Seu valor' +
    (comTaxaDoDinheiro ? ' − Taxa das vendas em dinheiro' : '') +
    (comRende ? ' + Rende Mais' : '') +
    (comAporte ? ' − Aporte descontado' : '') +
    ' − Já pago.',
};

/** As frases da conta de cima para baixo (OS-499). Texto que o produtor lê. */
export const FRASES_DA_CONTA = {
  vendas: 'Ingressos vendidos no site, no totem e na maquininha (cartão e Pix), menos cupons e reembolsos.',
  taxa: 'Taxa de serviço dos lotes "Sem taxa": você paga, e a FestPag retém deste valor.',
  semTaxaEmbutida: 'Nenhuma venda em lote "Sem taxa": a taxa de serviço foi paga por quem comprou.',
  taxaIndisponivel: 'Não foi possível calcular agora. O seu valor e o repasse não mudam.',
  /** Membro da produtora que não é o dono: a taxa e os repasses são só do dono. */
  taxaSemAcesso: 'Só o dono da conta vê a taxa e os repasses.',
  vendasSemTaxa: 'Aparece junto com a taxa embutida.',
  seuValor: 'Vendas pela FestPag menos a taxa embutida. É a base do seu repasse.',
  jaPago: 'Repasses já transferidos para você.',
  emPagamento: (valor: number) => ` Inclui ${formatBRL(valor)} já pedido, em pagamento.`,
  direto: 'Venda manual e dinheiro. O valor ficou com você e não passa pela FestPag, por isso está fora da conta acima.',
};

export interface NumerosDaRegua {
  /**
   * Valor para o produtor das vendas que passaram pela FestPag (`order_producer_value`,
   * sem venda manual e sem dinheiro), já sem a taxa embutida: o "Seu valor" (OS-499).
   */
  seuValor: number;
  /**
   * Taxa de serviço dos lotes "Sem taxa" retida pela FestPag nessas vendas (do banco,
   * `producer_order_fee_split`). null = não deu para saber: mostra "—" e as Vendas
   * pela FestPag ficam iguais ao Seu valor.
   */
  taxaEmbutida: number | null;
  /** Repasses pedidos e ainda não pagos, que estão dentro do "A receber" (OS-499). */
  emPagamento?: number;
  /**
   * Quem vê não é o dono da conta (membro da produtora): a taxa embutida nunca vem, e a
   * frase diz isso em vez de "não foi possível calcular agora" (OS-499).
   */
  semAcessoAoRepasse?: boolean;
  /**
   * Venda manual e dinheiro: o produtor recebeu na mão, não passou pela FestPag. No
   * dinheiro, inclui a taxa das vendas em dinheiro (OS-416).
   */
  recebidoDireto: number;
  /**
   * Taxa das vendas em dinheiro na maquininha (OS-416): está em "Recebido direto" e
   * sai de "A receber". Só serve para as frases; 0 ou ausente = não aparecem.
   */
  taxaDoDinheiro?: number;
  /**
   * Parte da taxa do dinheiro que já saiu do "A receber" mostrado (frase B). Ausente =
   * `taxaDoDinheiro`. No total do Financeiro é só a dos eventos que não estão devendo:
   * cada evento é uma conta, e a dívida de um não abate o saldo de outro.
   */
  taxaNoAReceber?: number;
  /**
   * O que a FestPag ainda vai transferir. null = não deu para saber (mostra "—").
   * Negativo = o produtor deve à FestPag (só num evento com taxa no dinheiro; o total
   * do Financeiro soma só o que dá para sacar).
   */
  aReceber: number | null;
  /** Repasses já transferidos. null = não deu para saber (mostra "—"). */
  jaPago: number | null;
  /**
   * Rende Mais (OS-418) que AINDA está no "A receber" (evento que acabou e não foi
   * pago todo). É o da frase "Inclui". 0 ou ausente = sem frase.
   */
  rendeMais?: number;
  /**
   * Rende Mais que entrou na conta do evento (evento que acabou), pago ou não. É o da
   * conta escrita ("+ Rende Mais"). Ausente = `rendeMais`.
   */
  rendeMaisNaConta?: number;
  /**
   * Rende Mais ainda segurado (evento que não acabou, decisão do Gabriel de 30/11):
   * NÃO está em "A receber". 0 ou ausente = sem frase.
   */
  rendeMaisSegurado?: number;
  /**
   * Aporte já descontado (OS-418): já saiu de "A receber". 0 ou ausente = sem frase.
   */
  aporteDescontado?: number;
}

/** As frases do Rende Mais e do aporte, só quando há número na tela e valor a dizer. */
const fraseDoRendeMais = (n: NumerosDaRegua) =>
  n.aReceber == null
    ? ''
    : (n.rendeMais && n.rendeMais > 0.005 ? FRASES_DO_RENDE_MAIS_NA_REGUA.rendeMais(n.rendeMais) : '') +
      (n.aporteDescontado && n.aporteDescontado > 0.005 ? FRASES_DO_RENDE_MAIS_NA_REGUA.aporte(n.aporteDescontado) : '') +
      (n.rendeMaisSegurado && n.rendeMaisSegurado > 0.005 ? FRASES_DO_RENDE_MAIS_NA_REGUA.segurado(n.rendeMaisSegurado) : '');

const valor = (n: number | null, carregando?: boolean) => (carregando || n == null ? '—' : formatBRL(n));

/** A frase do "A receber da FestPag": dívida, taxa do dinheiro, em pagamento e Rende Mais. */
const dicaDoAReceber = (n: NumerosDaRegua) =>
  // Negativo só existe com taxa no dinheiro (useProducerFinance): é dívida.
  n.aReceber != null && n.aReceber < 0 && n.taxaDoDinheiro && n.taxaDoDinheiro > 0
    ? FRASES_DA_TAXA_DO_DINHEIRO.divida(-n.aReceber, n.taxaDoDinheiro)
    : 'O que a FestPag ainda vai transferir para você.' +
      // Sem o número (membro da produtora que não é o dono vê "—"), a frase não diz
      // que "já descontamos aqui": não há "aqui" na tela.
      (n.aReceber != null && (n.taxaNoAReceber ?? n.taxaDoDinheiro ?? 0) > 0
        ? FRASES_DA_TAXA_DO_DINHEIRO.aReceber(n.taxaNoAReceber ?? n.taxaDoDinheiro)
        : '') +
      // OS-499: pedido de repasse ainda sem baixa continua aqui; a frase diz quanto.
      (n.aReceber != null && (n.emPagamento ?? 0) > 0.005 ? FRASES_DA_CONTA.emPagamento(n.emPagamento) : '') +
      // OS-418: Rende Mais somado e aporte descontado, quando houver.
      fraseDoRendeMais(n);

type Sinal = '' | '−' | '=';

/**
 * A conta de cima para baixo (OS-499): Vendas pela FestPag − Taxa FestPag embutida =
 * Seu valor; Já pago; A receber. O "Recebido direto" NÃO está aqui: vai à parte.
 */
const LINHAS = (n: NumerosDaRegua) => {
  const taxa = n.taxaEmbutida;
  return [
    {
      chave: 'vendas',
      rotulo: 'Vendas pela FestPag',
      sinal: '' as Sinal,
      // Sem a taxa embutida não dá para saber as vendas: "—", nunca o Seu valor no lugar
      // (número errado com cara de certo, revisão 1 da OS-499).
      numero: taxa == null ? null : n.seuValor + taxa,
      dica: taxa == null ? FRASES_DA_CONTA.vendasSemTaxa : FRASES_DA_CONTA.vendas,
      icone: DollarSign,
    },
    {
      chave: 'taxa',
      rotulo: 'Taxa FestPag embutida',
      sinal: '−' as Sinal,
      numero: taxa,
      dica:
        taxa == null
          ? n.semAcessoAoRepasse
            ? FRASES_DA_CONTA.taxaSemAcesso
            : FRASES_DA_CONTA.taxaIndisponivel
          : taxa > 0.005
            ? FRASES_DA_CONTA.taxa
            : FRASES_DA_CONTA.semTaxaEmbutida,
      icone: Receipt,
    },
    {
      chave: 'seu-valor',
      rotulo: 'Seu valor',
      sinal: '=' as Sinal,
      numero: n.seuValor,
      dica: FRASES_DA_CONTA.seuValor,
      icone: Equal,
    },
    {
      chave: 'pago',
      rotulo: 'Já pago',
      sinal: '' as Sinal,
      numero: n.jaPago,
      dica: FRASES_DA_CONTA.jaPago,
      icone: ArrowUpRight,
    },
    {
      chave: 'receber',
      rotulo: 'A receber da FestPag',
      sinal: '' as Sinal,
      numero: n.aReceber,
      dica: dicaDoAReceber(n),
      icone: Banknote,
    },
  ];
};

/** O "Recebido direto por você", fora da conta (OS-499). */
const LINHA_DIRETO = (n: NumerosDaRegua) => ({
  chave: 'direto',
  rotulo: 'Recebido direto por você',
  numero: n.recebidoDireto,
  dica:
    FRASES_DA_CONTA.direto +
    (n.taxaDoDinheiro && n.taxaDoDinheiro > 0 ? FRASES_DA_TAXA_DO_DINHEIRO.recebidoDireto(n.taxaDoDinheiro) : ''),
  icone: Hand,
});

/** A conta escrita fecha com os números da tela? (Seu valor − taxa do dinheiro + Rende Mais − aporte − Já pago = A receber) */
const contaFecha = (n: NumerosDaRegua) => {
  if (n.aReceber == null || n.jaPago == null) return false;
  const esperado =
    n.seuValor - (n.taxaDoDinheiro ?? 0) + (n.rendeMaisNaConta ?? n.rendeMais ?? 0) - (n.aporteDescontado ?? 0) - n.jaPago;
  return Math.abs(esperado - n.aReceber) < 0.01;
};

/** Valor da linha: a taxa embutida aparece com o sinal de menos quando há taxa. */
const valorDaLinha = (l: { chave: string; numero: number | null }, carregando?: boolean) =>
  l.chave === 'taxa' && !carregando && l.numero != null && l.numero > 0.005
    ? `− ${formatBRL(l.numero)}`
    : valor(l.numero, carregando);

/** A conta lado a lado e o recebido direto à parte (Financeiro, aba Financeiro do evento). */
export function ReguaEmCartoes({ numeros, carregando }: { numeros: NumerosDaRegua; carregando?: boolean }) {
  const direto = LINHA_DIRETO(numeros);
  return (
    <div className="space-y-3" data-testid="regua-do-dinheiro">
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
        {LINHAS(numeros).map((l) => (
          <Card
            key={l.chave}
            className={cn(l.chave === 'receber' && 'border-primary/40 bg-gradient-to-br from-primary/10 to-primary/5')}
            data-regua={l.chave}
          >
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider">
                <l.icone className="w-4 h-4 flex-shrink-0" /> {l.rotulo}
              </div>
              <div
                className={cn('text-2xl font-bold mt-1.5 tabular-nums break-words', l.chave === 'taxa' && 'text-muted-foreground')}
                data-regua-valor={l.chave}
              >
                {valorDaLinha(l, carregando)}
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-snug">{l.dica}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {/* À parte: o que o produtor recebeu direto não entra na conta acima (OS-499). */}
      <div
        className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 rounded-lg border border-dashed px-4 py-3 bg-muted/30"
        data-regua={direto.chave}
      >
        <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider shrink-0">
          <direto.icone className="w-4 h-4 flex-shrink-0" /> {direto.rotulo}
        </div>
        <div className="text-lg font-semibold tabular-nums shrink-0" data-regua-valor={direto.chave}>
          {valor(direto.numero, carregando)}
        </div>
        <p className="text-[11px] text-muted-foreground leading-snug">{direto.dica}</p>
      </div>
    </div>
  );
}

/** A conta um embaixo do outro, com a conta escrita e o recebido direto à parte (Financeiro do evento). */
export function ReguaEmLista({ numeros, carregando }: { numeros: NumerosDaRegua; carregando?: boolean }) {
  const direto = LINHA_DIRETO(numeros);
  return (
    <div className="space-y-3 text-sm" data-testid="regua-do-dinheiro">
      {LINHAS(numeros).map((l) => (
        <div
          key={l.chave}
          className={cn(
            'flex justify-between gap-3',
            (l.chave === 'seu-valor' || l.chave === 'receber') && 'border-t pt-3 font-semibold',
          )}
          data-regua={l.chave}
        >
          <div className="min-w-0">
            <div className={cn(l.chave === 'receber' || l.chave === 'seu-valor' ? 'text-foreground' : 'text-muted-foreground')}>
              {l.sinal ? `${l.sinal} ` : ''}{l.rotulo}
            </div>
            <div className="text-[11px] text-muted-foreground font-normal leading-snug">{l.dica}</div>
          </div>
          <span className="tabular-nums whitespace-nowrap" data-regua-valor={l.chave}>
            {valorDaLinha(l, carregando)}
          </span>
        </div>
      ))}
      {/* A conta escrita só aparece quando fecha. Num evento cujo repasse juntou outro
          dinheiro (ex.: maquininha da portaria do sistema do totem, aluguel descontado), o
          "Já pago" passa do Seu valor, o "A receber" trava em R$ 0,00 e a frase mentiria
          (revisão 1 da OS-499; Carlos Caetano 37 Anos, 10/12/2026). */}
      {contaFecha(numeros) && (
      <p className="text-[11px] text-muted-foreground border-t pt-2">
        {FRASES_DO_RENDE_MAIS_NA_REGUA.conta(
          (numeros.rendeMaisNaConta ?? numeros.rendeMais ?? 0) > 0.005,
          (numeros.aporteDescontado ?? 0) > 0.005,
          (numeros.taxaDoDinheiro ?? 0) > 0.005,
        )}
      </p>
      )}
      <div className="flex justify-between gap-3 rounded-md border border-dashed px-3 py-2 bg-muted/30" data-regua={direto.chave}>
        <div className="min-w-0">
          <div className="text-muted-foreground">{direto.rotulo}</div>
          <div className="text-[11px] text-muted-foreground font-normal leading-snug">{direto.dica}</div>
        </div>
        <span className="tabular-nums whitespace-nowrap" data-regua-valor={direto.chave}>
          {valor(direto.numero, carregando)}
        </span>
      </div>
    </div>
  );
}
