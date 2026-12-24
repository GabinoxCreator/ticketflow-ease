// pixQueNaoNasce: o provedor não criou a cobrança Pix (OS-551, achado S18 do check-up de 22/12).
//
// Entre 01/10 e 22/12/2026, 31 pedidos Pix morreram assim, em 4 dias, todos sem o motivo
// gravado, e a casa só soube quando alguém reclamou. Agora o motivo fica no pedido, na mesma
// coluna e no mesmo formato do cartão (`motivoDaFalha`), e a terceira falha seguida avisa.
//
// Quem usa: marcel-create-pix e marcel-create-seat-pix.

import { avisarGestao } from './avisarGestao.ts';
import type { RespostaPix } from './marcel.ts';
import { motivoDaFalha } from './motivoDaFalha.ts';

const SYSTEM_ACTOR = '95628c4a-8040-44ed-83c5-d6a5b8793926';

const log = (passo: string, d?: unknown) =>
  console.log(`[PIX-NAO-NASCEU] ${passo}${d ? ` - ${JSON.stringify(d)}` : ''}`);

/**
 * O provedor respondeu, e na resposta não há cobrança que dê para pagar. Veio id sem código?
 * O id fica aqui, no texto, e não em `provider_transaction_id`: ninguém recebeu esse Pix, e a
 * coluna preenchida é o que diz "nasceu".
 */
export function motivoSemCobranca(prov: RespostaPix | null | undefined): string {
  return motivoDaFalha('recusa', {
    codigo: [prov?.http ? `HTTP ${prov.http}` : null, prov?.error].filter(Boolean).join(' '),
    mensagem: [
      prov?.transactionId ? `transação ${prov.transactionId} veio sem o código do Pix` : null,
      prov?.message,
    ].filter(Boolean).join(' · '),
  });
}

/**
 * Avisa a casa quando o Pix do site parou de nascer. Chamar DEPOIS de gravar a falha no
 * pedido: quem conta é o banco (`pix_falhas_seguidas`), três seguidas sem um Pix bom no meio
 * e no máximo um aviso por hora. Nunca lança.
 */
export async function avisarPixFalhando(admin: any): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc('pix_falhas_seguidas');
    if (error) {
      log('Não deu para contar as falhas seguidas', { msg: error.message });
      return false;
    }
    if (!data?.avisar) return false;

    const desde = new Date(data.primeira).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    const saiu = await avisarGestao({
      tipo: 'pagamento',
      titulo: `Pix do site falhando: ${data.quantas} seguidos`,
      mensagem: `Nenhum Pix nasce no site desde ${desde}`
        + ` (${data.compradores} ${data.compradores === 1 ? 'comprador tentou' : 'compradores tentaram'}).`
        + ` Último motivo: ${data.ultimo_motivo}`,
    });
    if (!saiu) {
      // O banco já anotou o aviso; anotar que ele não saiu libera a próxima falha.
      await admin.from('audit_logs').insert({
        actor_id: SYSTEM_ACTOR, action: 'pix_falhando_aviso_nao_saiu', target_type: 'system', target_id: null,
        metadata: { aviso: data.aviso },
      });
    }
    log(saiu ? 'Casa avisada' : 'Aviso NÃO saiu', data);
    return saiu;
  } catch (e) {
    log('Falha ao avisar (não fatal)', { msg: e instanceof Error ? e.message : String(e) });
    return false;
  }
}
