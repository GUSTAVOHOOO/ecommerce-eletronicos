import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';

export type StatusPedido = components['schemas']['StatusPedido'];
export type PapelTransicao = 'CLIENTE' | 'ADMINISTRADOR' | 'OPERADOR_LOGISTICO' | 'SISTEMA';
export type PedidoTravado = { id: string; numero: string; status: StatusPedido; cliente_id: string };

export type TransicaoPedido = {
  pedidoId: string;
  para: StatusPedido;
  ator: { papel: PapelTransicao; usuarioId: string | null };
  observacao?: string;
  envio?: { transportadora: string; codigoRastreio: string };
  /** Instante real do evento quando ele não é o da transação (ex.: aprovação no gateway). */
  carimbos?: { pagoEm?: Date };
  /** Campos extras do payload PEDIDO_STATUS_ALTERADO (ex.: pagamentoId). */
  evento?: Record<string, unknown>;
};

export type ResultadoTransicao =
  | { mudou: false; pedido: PedidoTravado }
  | { mudou: true; pedido: PedidoTravado; de: StatusPedido };

/** RN-PED-08 por papel: as mesmas triplas do ck_historico_transicao. Entregue e Cancelado são finais. */
const TRANSICOES: Partial<Record<`${StatusPedido}>${StatusPedido}`, readonly PapelTransicao[]>> = {
  'AGUARDANDO_PAGAMENTO>PAGO': ['SISTEMA'],
  'AGUARDANDO_PAGAMENTO>CANCELADO': ['CLIENTE', 'ADMINISTRADOR', 'SISTEMA'],
  'PAGO>EM_SEPARACAO': ['OPERADOR_LOGISTICO'],
  'PAGO>CANCELADO': ['CLIENTE', 'ADMINISTRADOR'],
  'EM_SEPARACAO>CANCELADO': ['CLIENTE', 'ADMINISTRADOR'],
  'EM_SEPARACAO>ENVIADO': ['OPERADOR_LOGISTICO'],
  'ENVIADO>ENTREGUE': ['OPERADOR_LOGISTICO'],
};

export function transicaoPermitida(de: StatusPedido, para: StatusPedido, papel: PapelTransicao): boolean {
  return TRANSICOES[`${de}>${para}`]?.includes(papel) ?? false;
}

/**
 * Único caminho para mudar o Status de um Pedido (RN-PED-08, RN-PED-09). Roda na transação do
 * chamador; pré-condições de outras tabelas (Ocorrência aberta, Estorno) ficam com quem chama.
 */
export async function transicionarPedido(m: EntityManager, t: TransicaoPedido): Promise<ResultadoTransicao> {
  const [pedido] = (await m.query(
    'SELECT id, numero, status, cliente_id FROM pedidos WHERE id = $1 FOR UPDATE',
    [t.pedidoId],
  )) as PedidoTravado[];
  if (!pedido)
    throw new ProblemaException({
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
      title: 'Recurso não encontrado',
      detail: 'Pedido não encontrado.',
    });
  if (pedido.status === t.para) return { mudou: false, pedido };
  const de = pedido.status;
  if (!transicaoPermitida(de, t.para, t.ator.papel))
    throw new ProblemaException({
      status: 409,
      codigo: 'TRANSICAO_INVALIDA',
      title: 'Transição inválida',
      detail: 'O Status atual do Pedido não permite esta mudança.',
    });

  const [carimbo, extras] = carimbosDoDestino(t);
  await m.query(`UPDATE pedidos SET status = $2${carimbo} WHERE id = $1`, [pedido.id, t.para, ...extras]);
  await m.query(
    'INSERT INTO historico_pedido (pedido_id, status_anterior, status_novo, autor_id, autor_papel, observacao) VALUES ($1, $2, $3, $4, $5, $6)',
    [pedido.id, de, t.para, t.ator.usuarioId, t.ator.papel, t.observacao ?? null],
  );
  const payload = {
    ...t.evento,
    pedidoId: pedido.id,
    numeroPedido: Number(pedido.numero),
    statusAnterior: de,
    statusNovo: t.para,
  };
  await m.query(
    "INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ($1, 'PEDIDO', $2, $3::jsonb)",
    ['PEDIDO_STATUS_ALTERADO', pedido.id, JSON.stringify(payload)],
  );
  return { mudou: true, pedido: { ...pedido, status: t.para }, de };
}

/** Colunas que os CHECK ck_pedidos_* exigem em cada destino, a partir do parâmetro $3. */
function carimbosDoDestino(t: TransicaoPedido): [string, unknown[]] {
  switch (t.para) {
    case 'PAGO':
      return [', pago_em = COALESCE($3::timestamptz, now())', [t.carimbos?.pagoEm ?? null]];
    case 'CANCELADO':
      return [', cancelado_em = now(), motivo_cancelamento = $3', [t.observacao ?? null]];
    case 'ENVIADO':
      if (!t.envio) throw new Error('Transportadora e Código de Rastreio são obrigatórios para Enviado.');
      return [
        ', enviado_em = now(), transportadora = $3, codigo_rastreio = $4',
        [t.envio.transportadora, t.envio.codigoRastreio],
      ];
    case 'ENTREGUE':
      return [', entregue_em = now()', []];
    default:
      return ['', []];
  }
}
