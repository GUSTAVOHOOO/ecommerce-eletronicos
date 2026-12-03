import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';

type OcorrenciaSaida = components['schemas']['OcorrenciaSaida'];
export type LinhaOcorrencia = Omit<OcorrenciaSaida, 'numeroPedido' | 'resolvidaEm' | 'criadoEm'> & {
  numeroPedido: string;
  resolvidaEm: Date | string | null;
  criadoEm: Date | string;
};

/** SELECT do formato OcorrenciaSaida, com os nomes de quem abriu e de quem resolveu; o chamador põe WHERE e ORDER BY. */
export const SELECT_OCORRENCIA = `SELECT o.id, o.pedido_id AS "pedidoId", p.numero AS "numeroPedido", o.tipo, o.descricao, o.status,
    o.aberta_por_id AS "abertaPorId", ua.nome AS "abertaPorNome", o.resolucao, o.observacao_resolucao AS "observacaoResolucao",
    o.resolvida_por_id AS "resolvidaPorId", ur.nome AS "resolvidaPorNome", o.resolvida_em AS "resolvidaEm", o.criado_em AS "criadoEm"
    FROM ocorrencias o JOIN pedidos p ON p.id = o.pedido_id JOIN usuarios ua ON ua.id = o.aberta_por_id
    LEFT JOIN usuarios ur ON ur.id = o.resolvida_por_id`;

export function mapearOcorrencia(o: LinhaOcorrencia): OcorrenciaSaida {
  return {
    ...o,
    numeroPedido: Number(o.numeroPedido), // bigint chega do node-pg como texto
    resolvidaEm: o.resolvidaEm === null ? null : new Date(o.resolvidaEm).toISOString(),
    criadoEm: new Date(o.criadoEm).toISOString(),
  };
}

/** Ocorrências de um Pedido no formato OcorrenciaSaida (RN-LOG-02..04), na transação do chamador. */
export async function listarOcorrenciasDoPedido(m: EntityManager, pedidoId: string): Promise<OcorrenciaSaida[]> {
  const linhas = (await m.query(`${SELECT_OCORRENCIA} WHERE o.pedido_id = $1 ORDER BY o.criado_em ASC, o.id ASC`, [
    pedidoId,
  ])) as LinhaOcorrencia[];
  return linhas.map(mapearOcorrencia);
}
