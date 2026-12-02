import type { components } from '@loja/contrato';

export type TipoEventoOutbox = components['schemas']['TipoEventoOutbox'];
export type TipoNotificacao = components['schemas']['TipoNotificacao'];
type StatusPedido = components['schemas']['StatusPedido'];

export interface EventoOutbox {
  tipo: TipoEventoOutbox;
  agregadoId: string;
  payload: Record<string, unknown>;
}

/** Quem recebe: o Cliente dono do Pedido ou todos os Usuários ativos de um papel. */
export type AlvoNotificacao = 'CLIENTE_DO_PEDIDO' | 'OPERADOR_LOGISTICO' | 'ADMINISTRADOR';

export interface RegraNotificacao {
  alvo: AlvoNotificacao;
  tipo: TipoNotificacao;
  titulo: string;
  texto: string;
  pedidoId: string | null;
  produtoId: string | null;
  ocorrenciaId: string | null;
}

const ROTULO_STATUS: Record<StatusPedido, string> = { AGUARDANDO_PAGAMENTO: 'aguardando pagamento', PAGO: 'pago',
  EM_SEPARACAO: 'em separação', ENVIADO: 'enviado', ENTREGUE: 'entregue', CANCELADO: 'cancelado' };
const ROTULO_OCORRENCIA: Record<components['schemas']['TipoOcorrencia'], string> = {
  ESTOQUE_DIVERGENTE: 'estoque divergente', AVARIA: 'avaria', ENDERECO_INVALIDO: 'endereço inválido' };

const ROTULO_TRANSPORTADORA: Record<components['schemas']['Transportadora'], string> = {
  CORREIOS: 'Correios', JADLOG: 'Jadlog', LOGGI: 'Loggi', ENTREGA_PROPRIA: 'Entrega própria' };

const corte = (valor: string, limite: number) => (valor.length > limite ? `${valor.slice(0, limite - 1)}…` : valor);

function regra(alvo: AlvoNotificacao, tipo: TipoNotificacao, titulo: string, texto: string, ids: Partial<RegraNotificacao>) {
  return { alvo, tipo, titulo: corte(titulo, 120), texto: corte(texto, 500), pedidoId: null, produtoId: null, ocorrenciaId: null, ...ids };
}

/**
 * Destinatários e textos de cada evento do outbox (RN-NOT-01 a RN-NOT-03, D-59, UC-SIS-04 passo 3).
 * `OCORRENCIA_ABERTA` tem a Ocorrência como agregado e o Pedido no payload (ck_notificacoes_tipo exige os dois).
 */
export function regrasDoEvento({ tipo, agregadoId, payload }: EventoOutbox): RegraNotificacao[] {
  const pedido = { pedidoId: agregadoId };
  const numero = `nº ${String(payload.numeroPedido ?? '')}`.trim();
  switch (tipo) {
    case 'PEDIDO_STATUS_ALTERADO': {
      const status = payload.statusNovo as StatusPedido;
      const rotulo = ROTULO_STATUS[status] ?? String(status);
      const transp = ROTULO_TRANSPORTADORA[payload.transportadora as keyof typeof ROTULO_TRANSPORTADORA];
      const rastreio =
        status === 'ENVIADO' && transp && typeof payload.codigoRastreio === 'string'
          ? ` Transportadora: ${transp}. Código de Rastreio: ${payload.codigoRastreio}.`
          : '';
      const regras = [
        regra('CLIENTE_DO_PEDIDO', 'STATUS_PEDIDO', `Pedido ${numero}: ${rotulo}`, `O seu Pedido ${numero} agora está ${rotulo}.${rastreio}`, pedido),
      ];
      if (status === 'PAGO')
        regras.push(
          regra('OPERADOR_LOGISTICO', 'PEDIDO_PAGO', `Novo Pedido pago: ${numero}`, `O Pedido ${numero} foi pago e entrou na fila de separação.`, pedido),
        );
      return regras;
    }
    case 'PAGAMENTO_RECUSADO': {
      const motivo = typeof payload.motivoRecusa === 'string' ? ` Motivo: ${payload.motivoRecusa}` : '';
      return [
        regra('CLIENTE_DO_PEDIDO', 'PAGAMENTO_RECUSADO', `Pagamento recusado no Pedido ${numero}`, `O pagamento do Pedido ${numero} foi recusado.${motivo}`, pedido),
      ];
    }
    case 'ESTORNO_CONCLUIDO':
      return [
        regra('CLIENTE_DO_PEDIDO', 'ESTORNO_CONCLUIDO', `Estorno concluído no Pedido ${numero}`, `O estorno do Pedido ${numero} foi concluído.`, pedido),
      ];
    case 'ESTOQUE_MINIMO_ATINGIDO': {
      const nome = typeof payload.nomeProduto === 'string' ? `"${payload.nomeProduto}"` : 'um Produto';
      return [
        regra('ADMINISTRADOR', 'ESTOQUE_MINIMO', 'Estoque mínimo atingido', `O estoque de ${nome} chegou ao Estoque Mínimo.`, { produtoId: agregadoId }),
      ];
    }
    case 'OCORRENCIA_ABERTA': {
      const rotulo = ROTULO_OCORRENCIA[payload.tipo as keyof typeof ROTULO_OCORRENCIA] ?? 'problema';
      const ids = { ocorrenciaId: agregadoId, pedidoId: typeof payload.pedidoId === 'string' ? payload.pedidoId : null };
      return [
        regra('ADMINISTRADOR', 'OCORRENCIA_ABERTA', `Ocorrência no Pedido ${numero}`, `Foi aberta uma Ocorrência de ${rotulo} no Pedido ${numero}.`, ids),
      ];
    }
    default:
      return [];
  }
}
