import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { QueryFailedError } from 'typeorm';
import { PAPEIS } from '../../common/auth/acesso.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { AvaliacoesController } from './avaliacoes.controller.js';
import { AvaliacoesService } from './avaliacoes.service.js';

const CLIENTE = 'cliente-1';
const PRODUTO = '019a0e10-1111-7000-8000-000000000001';
const AVALIACAO = '019a0e10-2222-7000-8000-000000000002';
const sessao = { usuarioId: CLIENTE, papel: 'CLIENTE' } as never;
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

const linhaAvaliacao = (extra: object = {}) => ({
  id: AVALIACAO,
  produto_id: PRODUTO,
  produto_nome: 'Fone',
  produto_slug: 'fone',
  nota: 4,
  comentario: 'bom',
  oculta: false,
  motivo_ocultacao: null,
  criado_em: new Date('2026-01-01T00:00:00Z'),
  atualizado_em: new Date('2026-01-01T00:00:00Z'),
  ...extra,
});

type Opcoes = { produto?: boolean; entregue?: boolean; duplicata?: boolean; corrida?: boolean; dono?: string; oculta?: boolean };

function fixture(o: Opcoes = {}) {
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.includes('FROM produtos WHERE id = $1 FOR UPDATE')) return o.produto === false ? [] : [{ id: PRODUTO }];
    if (sql.includes('FROM pedidos')) return o.entregue === false ? [] : [{ ok: 1 }];
    if (sql.includes('FROM avaliacoes WHERE cliente_id = $1 AND produto_id = $2')) return o.duplicata ? [{ id: AVALIACAO }] : [];
    if (sql.includes('INSERT INTO avaliacoes')) {
      if (o.corrida) throw new QueryFailedError('INSERT', [], Object.assign(new Error('dup'), { code: '23505' }));
      return [{ id: AVALIACAO }];
    }
    if (sql.includes('FROM avaliacoes WHERE id = $1 AND cliente_id = $2')) {
      return o.dono === 'outro' ? [] : [{ id: AVALIACAO, produto_id: PRODUTO }];
    }
    if (sql.includes('UPDATE avaliacoes')) return [{ id: AVALIACAO }];
    if (sql.includes('UPDATE produtos')) return [];
    if (sql.includes('JOIN produtos')) {
      return [linhaAvaliacao({ oculta: !!o.oculta, motivo_ocultacao: o.oculta ? 'ofensivo' : null })];
    }
    return [];
  });
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) =>
    fn({ query } as unknown as EntityManager),
  );
  const service = new AvaliacoesService({ transaction, query } as unknown as DataSource);
  return { service, query, controller: new AvaliacoesController(service) };
}
const achar = (q: jest.Mock<Query>, t: string) => q.mock.calls.find(([s]) => s.includes(t));
const falha = async (fn: () => unknown) => {
  try {
    await fn();
  } catch (e) {
    return e as ProblemaException;
  }
  throw new Error('esperava falha');
};

describe('AvaliacoesService.criar', () => {
  it('RN-AVA-01: com Pedido Entregue grava e recalcula só sobre visíveis, após travar o Produto', async () => {
    const f = fixture();
    const saida = (await f.controller.criar(sessao, PRODUTO, { nota: 4, comentario: ' bom ' })) as { id: string; produtoSlug: string };
    expect(saida).toMatchObject({ id: AVALIACAO, produtoSlug: 'fone' });
    expect(achar(f.query, 'JOIN produtos')![0]).toContain('p.slug AS produto_slug');
    expect(f.query.mock.calls[0]![0]).toContain('FOR UPDATE');
    expect(achar(f.query, 'FROM pedidos')![0]).toContain("'ENTREGUE'");
    expect(achar(f.query, 'INSERT INTO avaliacoes')![1]).toEqual([CLIENTE, PRODUTO, 4, 'bom']);
    const recalculo = achar(f.query, 'UPDATE produtos')![0];
    expect(recalculo).toContain('NOT oculta');
    expect(recalculo).toContain('total_avaliacoes');
  });

  it('RN-AVA-01: sem Pedido Entregue (ou só Pedido em outro Status) é 403 AVALIACAO_NAO_PERMITIDA e não grava', async () => {
    const f = fixture({ entregue: false });
    const e = await falha(() => f.service.criar(CLIENTE, PRODUTO, { nota: 5, comentario: null }));
    expect([e.getStatus(), e.codigo]).toEqual([403, 'AVALIACAO_NAO_PERMITIDA']);
    expect(achar(f.query, 'INSERT INTO avaliacoes')).toBeUndefined();
  });

  it('Produto inexistente é 404', async () => {
    const e = await falha(() => fixture({ produto: false }).service.criar(CLIENTE, PRODUTO, { nota: 5, comentario: null }));
    expect(e.getStatus()).toBe(404);
  });

  it('duplicata é 409 AVALIACAO_JA_EXISTE, também na corrida (23505)', async () => {
    for (const o of [{ duplicata: true }, { corrida: true }]) {
      const e = await falha(() => fixture(o).service.criar(CLIENTE, PRODUTO, { nota: 5, comentario: null }));
      expect([e.getStatus(), e.codigo]).toEqual([409, 'AVALIACAO_JA_EXISTE']);
    }
  });

  it('validação: nota inteira 1..5, comentário até 2.000 após trim, campo extra, produtoId inválido (400)', async () => {
    const f = fixture();
    const invalidos: Array<[string, unknown]> = [
      [PRODUTO, { nota: 0 }],
      [PRODUTO, { nota: 6 }],
      [PRODUTO, { nota: 3.5 }],
      [PRODUTO, { nota: '3' }],
      [PRODUTO, {}],
      [PRODUTO, { nota: 3, comentario: 'a'.repeat(2001) }],
      [PRODUTO, { nota: 3, extra: 1 }],
      ['x', { nota: 3 }],
    ];
    for (const [id, corpo] of invalidos) expect((await falha(() => f.controller.criar(sessao, id, corpo))).getStatus()).toBe(400);
    await f.controller.criar(sessao, PRODUTO, { nota: 3, comentario: ` ${'a'.repeat(2000)} ` });
    await f.controller.criar(sessao, PRODUTO, { nota: 3, comentario: '   ' });
    const comentarios = f.query.mock.calls
      .filter(([s]) => s.includes('INSERT INTO avaliacoes'))
      .map(([, p]) => (p as unknown[])[3]);
    expect(comentarios).toEqual(['a'.repeat(2000), null]);
  });
});

describe('AvaliacoesService.editar', () => {
  it('só o autor: de outra pessoa ou inexistente é 404 e não altera', async () => {
    const f = fixture({ dono: 'outro' });
    expect((await falha(() => f.controller.editar(sessao, AVALIACAO, { nota: 2 }))).getStatus()).toBe(404);
    expect(achar(f.query, 'UPDATE avaliacoes')).toBeUndefined();
    expect(achar(f.query, 'UPDATE produtos')).toBeUndefined();
  });

  it('autor edita com o mesmo lock e recalcula; a ocultação é mantida', async () => {
    const f = fixture({ oculta: true });
    const saida = (await f.controller.editar(sessao, AVALIACAO, { nota: 2, comentario: null })) as {
      oculta: boolean;
      motivoOcultacao: string;
    };
    expect(saida).toMatchObject({ oculta: true, motivoOcultacao: 'ofensivo' });
    expect(saida).toMatchObject({ produtoSlug: 'fone' });
    expect(achar(f.query, 'UPDATE avaliacoes')![0]).not.toMatch(/oculta\s*=/);
    expect(achar(f.query, 'FROM produtos WHERE id = $1 FOR UPDATE')).toBeDefined();
    expect(achar(f.query, 'UPDATE produtos')![0]).toContain('NOT oculta');
  });

  it('avaliacaoId inválido é 400', async () => {
    expect((await falha(() => fixture().controller.editar(sessao, 'x', { nota: 2 }))).getStatus()).toBe(400);
  });
});

describe('AvaliacoesService.listarMinhas', () => {
  it('pagina, mais recente primeiro, inclui ocultas com motivo (RN-AVA-05)', async () => {
    const itens = [{ id: AVALIACAO, produtoSlug: 'fone', oculta: true, motivoOcultacao: 'ofensivo' }];
    const query = jest.fn<Query>().mockResolvedValue([{ page: 1, total: 1, itens }]);
    const c = new AvaliacoesController(new AvaliacoesService({ query } as unknown as DataSource));
    expect(await c.listarMinhas(sessao, { page: '1', size: '10' })).toEqual({ itens, page: 1, size: 10, total: 1 });
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toMatch(/ORDER BY[^)]*DESC/);
    expect(sql).not.toMatch(/WHERE\s+NOT\s+a\.oculta/);
    expect(sql).toContain("'produtoSlug', t.produto_slug");
    expect((params as unknown[])[0]).toBe(CLIENTE);
    expect((await falha(() => c.listarMinhas(sessao, { size: '51' }))).getStatus()).toBe(400);
  });
});

describe('metadados de acesso', () => {
  it('rotas só para CLIENTE', () => {
    for (const m of ['criar', 'editar', 'listarMinhas'] as const) {
      expect(Reflect.getMetadata(PAPEIS, AvaliacoesController.prototype[m])).toEqual(['CLIENTE']);
    }
  });
});
