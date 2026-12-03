import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';
import type { ConsultaPedidosService } from './consulta-pedidos.service.js';
import { listarOcorrenciasDoPedido } from './ocorrencias-saida.js';

type S = components['schemas'];

/**
 * PedidoAdminDetalheSaida na transação do chamador: o detalhe do Cliente mais Cliente, atraso e
 * Ocorrências. Cliente anonimizado (RN-LEG-08) sai como "Cliente", sem dado pessoal.
 */
export async function montarDetalheAdmin(
  m: EntityManager,
  consulta: ConsultaPedidosService,
  pedido: { id: string; clienteId: string; atrasado: boolean },
): Promise<S['PedidoAdminDetalheSaida']> {
  const detalhe = await consulta.obterDetalhe(m, pedido.clienteId, pedido.id);
  const [cliente] = (await m.query(
    `SELECT id, CASE WHEN anonimizado_em IS NULL THEN nome ELSE 'Cliente' END AS nome,
    CASE WHEN anonimizado_em IS NULL THEN email END AS email, anonimizado_em IS NOT NULL AS anonimizado
    FROM usuarios WHERE id = $1`,
    [pedido.clienteId],
  )) as Array<S['ClienteResumoAdminSaida']>;
  if (!cliente) throw new Error('Cliente do Pedido não encontrado.');
  return { ...detalhe, cliente, atrasado: pedido.atrasado, ocorrencias: await listarOcorrenciasDoPedido(m, pedido.id) };
}
