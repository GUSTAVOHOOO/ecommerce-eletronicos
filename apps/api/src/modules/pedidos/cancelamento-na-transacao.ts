import type { EntityManager } from 'typeorm';
import { registrarAuditoria } from '../../common/auditoria/registrar-auditoria.js';
import type { EstornosService } from '../pagamentos/estornos.service.js';
import { devolverReservas } from './devolucao-reservas.js';
import { transicionarPedido, type ResultadoTransicao } from './transicao-pedido.js';

export type AtorCancelamento = { papel: 'CLIENTE' | 'ADMINISTRADOR'; usuarioId: string };
export type Cancelamento = { pedidoId: string; ator: AtorCancelamento; motivo: string | null };

const MOTIVO_CLIENTE = 'Cancelamento pelo Cliente';

/**
 * UC-COM-06 e UC-ADM-08 passo 5, na transação do chamador: Status e Histórico (com a trava do
 * Pedido), Pagamento pendente cancelado, Estorno SOLICITADO de cada Pagamento aprovado
 * (RN-CAN-03), devolução de Estoque e Cupom (RN-CAN-06) e, pelo Administrador, a auditoria.
 * Pedido já Cancelado é no-op. Os Estornos criados vão ao Gateway só depois do commit, por quem chama.
 */
export async function cancelarPedidoNaTransacao(
  m: EntityManager,
  estornos: Pick<EstornosService, 'solicitar'>,
  { pedidoId, ator, motivo }: Cancelamento,
): Promise<ResultadoTransicao & { estornos: string[] }> {
  const criados: string[] = [];
  // RN-CAN-05: Enviado ou Entregue dá 409 TRANSICAO_INVALIDA no helper.
  const r = await transicionarPedido(m, { pedidoId, para: 'CANCELADO', ator, ...(motivo === null ? {} : { observacao: motivo }) });
  if (!r.mudou) return { ...r, estornos: criados };
  // Ordem de travas da criação e do webhook: Pedido, Pagamentos, Produtos e Cupom.
  await m.query(`UPDATE pagamentos SET status = 'CANCELADO' WHERE pedido_id = $1 AND status = 'PENDENTE'`, [pedidoId]);
  const aprovados = (await m.query(
    `SELECT id FROM pagamentos WHERE pedido_id = $1 AND status = 'APROVADO' ORDER BY criado_em ASC, id ASC`,
    [pedidoId],
  )) as Array<{ id: string }>;
  for (const { id } of aprovados) {
    const estorno = await estornos.solicitar(m, { pagamentoId: id, motivo: motivo ?? MOTIVO_CLIENTE, solicitadoPorId: ator.usuarioId });
    if (estorno) criados.push(estorno.id);
  }
  await devolverReservas(m, pedidoId, undefined, ator.usuarioId);
  // RF-ADM-14: só o cancelamento pelo Administrador entra na trilha.
  if (ator.papel === 'ADMINISTRADOR')
    await registrarAuditoria(m, { entidade: 'pedidos', entidadeId: pedidoId, acao: 'ALTERACAO', antes: { status: r.de },
      depois: { status: 'CANCELADO', motivo } });
  return { ...r, estornos: criados };
}
