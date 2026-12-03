import type { EntityManager } from 'typeorm';

type Item = { produto_id: string; quantidade: number };

/**
 * Único caminho para devolver o que um Pedido cancelado reservou (RN-CAN-06): Estoque com uma
 * Movimentação DEVOLUCAO por item (RN-EST-04, estoque = SUM das Movimentações) e o uso do
 * Cupom (RN-PRC-14). Roda na transação do chamador, depois de travar o Pedido; Produtos em
 * ordem crescente de id, a mesma ordem de travas da criação. O Cupom é idempotente: um uso com
 * devolvido_em preenchido não volta a decrementar o limite.
 */
export async function devolverReservas(
  m: EntityManager,
  pedidoId: string,
  motivo = 'Devolução por cancelamento do Pedido',
  autorId: string | null = null,
): Promise<void> {
  const itens = (await m.query(
    'SELECT produto_id, quantidade FROM itens_pedido WHERE pedido_id = $1 ORDER BY produto_id',
    [pedidoId],
  )) as Item[];
  for (const item of [...itens].sort((a, b) => (a.produto_id < b.produto_id ? -1 : 1))) {
    // UPDATE ... RETURNING direto viria como [linhas, contagem]; a CTE devolve só as linhas.
    const [produto] = (await m.query(
      'WITH atualizados AS (UPDATE produtos SET estoque = estoque + $2 WHERE id = $1 RETURNING estoque) SELECT estoque FROM atualizados',
      [item.produto_id, item.quantidade],
    )) as Array<{ estoque: number }>;
    if (!produto) throw new Error('Produto do Pedido não encontrado.');
    await m.query(
      `INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, pedido_id, motivo, autor_id) VALUES ($1, 'DEVOLUCAO', $2, $3, $4, $5, $6)`,
      [item.produto_id, item.quantidade, produto.estoque, pedidoId, motivo, autorId],
    );
  }
  const [uso] = (await m.query(
    'WITH devolvidos AS (UPDATE usos_cupom SET devolvido_em = now() WHERE pedido_id = $1 AND devolvido_em IS NULL RETURNING cupom_id) SELECT cupom_id FROM devolvidos',
    [pedidoId],
  )) as Array<{ cupom_id: string }>;
  // RN-PRC-14: o uso volta a contar para o limite total; a criação incrementa os dois juntos.
  if (uso) await m.query('UPDATE cupons SET usos = usos - 1 WHERE id = $1', [uso.cupom_id]);
}
