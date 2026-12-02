import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { avisarEstoqueMinimo } from './estoque-minimo.js';

const PRODUTO = '019a0e40-0000-7000-8000-000000000001';

function fake() {
  const query = jest.fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>().mockResolvedValue([]);
  return { query, m: { query } as unknown as EntityManager };
}

describe('avisarEstoqueMinimo (RN-EST-06)', () => {
  it.each([
    [8, 5, true],
    [6, 5, true],
    [8, 0, true],
    [5, 4, false],
    [5, 5, false],
    [4, 9, false],
    [9, 6, false],
  ])('de %i para %i com mínimo 5: avisa = %s', async (antes, depois, avisa) => {
    const f = fake();
    await avisarEstoqueMinimo(f.m, { produtoId: PRODUTO, nomeProduto: 'Mouse', antes, depois, minimo: 5 });
    expect(f.query).toHaveBeenCalledTimes(avisa ? 1 : 0);
  });

  it('grava ESTOQUE_MINIMO_ATINGIDO no outbox com o Produto como agregado e o nome no payload', async () => {
    const f = fake();
    await avisarEstoqueMinimo(f.m, { produtoId: PRODUTO, nomeProduto: 'Mouse', antes: 8, depois: 5, minimo: 5 });
    const [sql, params] = f.query.mock.calls[0]!;
    expect(sql).toContain('INSERT INTO outbox_eventos');
    expect(sql).toContain("'ESTOQUE_MINIMO_ATINGIDO'");
    expect(sql).toContain("'PRODUTO'");
    expect(params?.[0]).toBe(PRODUTO);
    expect(JSON.parse(params?.[1] as string)).toEqual({
      produtoId: PRODUTO,
      nomeProduto: 'Mouse',
      estoqueAtual: 5,
      estoqueMinimo: 5,
    });
  });
});
