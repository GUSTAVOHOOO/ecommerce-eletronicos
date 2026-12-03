import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';
import { registrarAuditoria } from '../../common/auditoria/registrar-auditoria.js';

export type DecisaoOcorrencia = {
  resolucao: components['schemas']['ResolucaoOcorrencia'];
  observacao: string;
  adminId: string;
};

/**
 * RN-LOG-04 e UC-ADM-09 4a: resolve só Ocorrência ABERTA (por id, ou a do Pedido na regra P1), na
 * transação do chamador, que já travou o Pedido. A CTE devolve só as linhas (R1); cada Ocorrência
 * resolvida entra na auditoria (RF-ADM-14). Devolve os ids resolvidos: vazio quando nenhuma estava aberta.
 */
export async function resolverOcorrenciasAbertas(
  m: EntityManager,
  alvo: { ocorrenciaId: string } | { pedidoId: string },
  d: DecisaoOcorrencia,
): Promise<string[]> {
  const [coluna, valor] = 'ocorrenciaId' in alvo ? ['id', alvo.ocorrenciaId] : ['pedido_id', alvo.pedidoId];
  const linhas = (await m.query(
    `WITH resolvidas AS (UPDATE ocorrencias SET status = 'RESOLVIDA', resolucao = $2, observacao_resolucao = $3,
    resolvida_por_id = $4, resolvida_em = now() WHERE ${coluna} = $1 AND status = 'ABERTA' RETURNING id) SELECT id FROM resolvidas`,
    [valor, d.resolucao, d.observacao, d.adminId],
  )) as Array<{ id: string }>;
  for (const { id } of linhas)
    await registrarAuditoria(m, {
      entidade: 'ocorrencias', entidadeId: id, acao: 'ALTERACAO',
      antes: { status: 'ABERTA', resolucao: null, observacaoResolucao: null },
      depois: { status: 'RESOLVIDA', resolucao: d.resolucao, observacaoResolucao: d.observacao },
    });
  return linhas.map((l) => l.id);
}
