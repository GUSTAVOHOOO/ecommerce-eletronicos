import type { EntityManager } from 'typeorm';

export type MudancaEstoque = { produtoId: string; nomeProduto: string; antes: number; depois: number; minimo: number };

/**
 * Único caminho do evento `ESTOQUE_MINIMO_ATINGIDO` (RN-EST-06, RN-NOT-03, decisão 8 do plano-m4):
 * grava no outbox só quando o Estoque cruza o Estoque Mínimo para baixo (antes acima, depois
 * menor ou igual). Roda na transação do chamador, com o Produto já travado.
 */
export async function avisarEstoqueMinimo(m: EntityManager, e: MudancaEstoque): Promise<void> {
  if (!(e.antes > e.minimo && e.depois <= e.minimo)) return;
  const payload = { produtoId: e.produtoId, nomeProduto: e.nomeProduto, estoqueAtual: e.depois, estoqueMinimo: e.minimo };
  await m.query(
    "INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ('ESTOQUE_MINIMO_ATINGIDO', 'PRODUTO', $1, $2::jsonb)",
    [e.produtoId, JSON.stringify(payload)],
  );
}
