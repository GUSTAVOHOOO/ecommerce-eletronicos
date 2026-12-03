import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { devolverReservas } from './devolucao-reservas.js';

type Item = { produto_id: string; quantidade: number };

/** Como o PostgresQueryRunner do TypeORM: UPDATE/DELETE fora de CTE devolvem [linhas, contagem], mesmo com RETURNING. */
const comoTypeorm = (sql: string, linhas: unknown[]): unknown[] =>
  /^\s*(UPDATE|DELETE)\b/i.test(sql) ? [linhas, linhas.length] : linhas;

function fixture(opcoes: { itens?: Item[]; cupomId?: string; cupomJaDevolvido?: boolean } = {}) {
  const estoque = new Map<string, number>();
  const responder = (sql: string, params: unknown[]): unknown[] => {
    if (sql.includes('FROM itens_pedido')) return opcoes.itens ?? [];
    if (sql.includes('UPDATE produtos')) {
      const novo = (estoque.get(params[0] as string) ?? 10) + (params[1] as number);
      estoque.set(params[0] as string, novo);
      return [{ estoque: novo }];
    }
    if (sql.includes('UPDATE usos_cupom'))
      return opcoes.cupomId && !opcoes.cupomJaDevolvido ? [{ cupom_id: opcoes.cupomId }] : [];
    return [];
  };
  const query = jest
    .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
    .mockImplementation(async (sql, params = []) => comoTypeorm(sql, responder(sql, params)));
  const m = { query } as unknown as EntityManager;
  const chamadas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  return { m, query, chamadas };
}

describe('devolverReservas (RN-EST-04, RN-PRC-14, RN-CAN-06)', () => {
  it('devolve o Estoque em ordem crescente de produto_id com uma Movimentação DEVOLUCAO por item', async () => {
    const f = fixture({
      itens: [
        { produto_id: 'prod-c', quantidade: 1 },
        { produto_id: 'prod-a', quantidade: 3 },
        { produto_id: 'prod-b', quantidade: 2 },
      ],
    });
    await devolverReservas(f.m, 'p1');
    expect(f.chamadas('FROM itens_pedido')[0]?.[0]).toContain('ORDER BY produto_id');
    expect(f.chamadas('FROM itens_pedido')[0]?.[1]).toEqual(['p1']);
    expect(f.chamadas('UPDATE produtos').map(([, p]) => p)).toEqual([
      ['prod-a', 3],
      ['prod-b', 2],
      ['prod-c', 1],
    ]);
    const movs = f.chamadas('INSERT INTO movimentacoes_estoque');
    expect(movs[0]?.[0]).toContain("'DEVOLUCAO'");
    expect(movs[0]?.[0]).toContain('autor_id');
    expect(movs.map(([, p]) => p)).toEqual([
      ['prod-a', 3, 13, 'p1', 'Devolução por cancelamento do Pedido', null],
      ['prod-b', 2, 12, 'p1', 'Devolução por cancelamento do Pedido', null],
      ['prod-c', 1, 11, 'p1', 'Devolução por cancelamento do Pedido', null],
    ]);
  });

  it('aceita o motivo e o autorId informados pelo chamador', async () => {
    const f = fixture({ itens: [{ produto_id: 'prod-a', quantidade: 1 }] });
    await devolverReservas(f.m, 'p1', 'Devolução por expiração do Prazo de Pagamento');
    expect(f.chamadas('INSERT INTO movimentacoes_estoque')[0]?.[1]).toEqual([
      'prod-a',
      1,
      11,
      'p1',
      'Devolução por expiração do Prazo de Pagamento',
      null,
    ]);
    await devolverReservas(f.m, 'p1', undefined, 'usuario-1');
    expect(f.chamadas('INSERT INTO movimentacoes_estoque')[1]?.[1]).toEqual([
      'prod-a',
      1,
      12,
      'p1',
      'Devolução por cancelamento do Pedido',
      'usuario-1',
    ]);
  });

  it('lê Estoque resultante e Cupom do RETURNING via CTE, não do [linhas, contagem] do UPDATE', async () => {
    const f = fixture({ itens: [{ produto_id: 'prod-a', quantidade: 4 }], cupomId: 'cupom-9' });
    await devolverReservas(f.m, 'p1');
    for (const trecho of ['UPDATE produtos', 'UPDATE usos_cupom'])
      expect(f.chamadas(trecho)[0]?.[0]).toMatch(/^WITH \w+ AS \(UPDATE .* RETURNING .*\) SELECT .* FROM \w+$/);
    expect(f.chamadas('INSERT INTO movimentacoes_estoque')[0]?.[1]?.[2]).toBe(14);
  });

  it('devolve o uso do Cupom e decrementa o limite total uma vez', async () => {
    const f = fixture({ cupomId: 'cupom-1' });
    await devolverReservas(f.m, 'p1');
    const uso = f.chamadas('UPDATE usos_cupom')[0];
    expect(uso?.[0]).toContain('devolvido_em = now()');
    expect(uso?.[0]).toContain('devolvido_em IS NULL');
    expect(uso?.[1]).toEqual(['p1']);
    const cupons = f.chamadas('UPDATE cupons');
    expect(cupons.map(([, p]) => p)).toEqual([['cupom-1']]);
    expect(cupons[0]?.[0]).toContain('usos = usos - 1');
  });

  it('Cupom já devolvido (devolvido_em preenchido): não mexe de novo no limite', async () => {
    const f = fixture({ cupomId: 'cupom-1', cupomJaDevolvido: true });
    await devolverReservas(f.m, 'p1');
    expect(f.chamadas('UPDATE usos_cupom')).toHaveLength(1);
    expect(f.query.mock.calls.some(([sql]) => sql.startsWith('UPDATE cupons'))).toBe(false);
  });

  it('Produto do item sumiu: falha para a transação desfazer tudo', async () => {
    const f = fixture({ itens: [{ produto_id: 'prod-x', quantidade: 1 }] });
    f.query.mockImplementation(async (sql) => (sql.includes('FROM itens_pedido') ? [{ produto_id: 'prod-x', quantidade: 1 }] : []));
    await expect(devolverReservas(f.m, 'p1')).rejects.toThrow('Produto do Pedido não encontrado.');
  });
});
