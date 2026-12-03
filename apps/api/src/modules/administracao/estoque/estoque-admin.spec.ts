import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { EstoqueAdminController } from './estoque-admin.controller.js';
import { EstoqueAdminService } from './estoque-admin.service.js';

const PRODUTO = '019a0e40-0000-7000-8000-000000000001';
const MOV = '019a0e40-0000-7000-8000-000000000002';
const ADMIN = '019a0e40-0000-7000-8000-000000000003';
const PEDIDO = '019a0e40-0000-7000-8000-000000000004';
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;
const CRIADO = new Date('2026-12-01T12:00:00Z');

/** Banco falso com estado: o Estoque travado é o da última Movimentação gravada. */
function fixture(inicial: { estoque: number; estoque_minimo: number } | null = { estoque: 8, estoque_minimo: 5 }) {
  const produto = inicial && { nome: 'Mouse', ...inicial };
  const isolamentos: string[] = [];
  const query = jest.fn<Query>().mockImplementation(async (sql, p = []) => {
    if (sql.includes('FROM produtos')) return produto ? [{ ...produto }] : [];
    if (sql.includes('UPDATE produtos')) {
      produto!.estoque = p[1] as number;
      return [];
    }
    if (sql.includes('INSERT INTO movimentacoes_estoque')) {
      const [produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id] = p;
      return [{ id: MOV, produto_id, tipo, quantidade, estoque_resultante, motivo, pedido_id: null, autor_id, autor_nome: 'Admin', criado_em: CRIADO }];
    }
    if (sql.includes('count(*)')) return [{ total: 21 }];
    if (sql.includes('FROM movimentacoes_estoque'))
      return [
        { id: MOV, produto_id: PRODUTO, tipo: 'RESERVA', quantidade: -2, estoque_resultante: 6, motivo: 'Reserva para pedido', pedido_id: PEDIDO, autor_id: null, autor_nome: null, criado_em: CRIADO },
      ];
    return [];
  });
  const m = { query } as unknown as EntityManager;
  const dataSource = {
    transaction: async (isolamento: string, fn: (m: EntityManager) => Promise<unknown>) => {
      isolamentos.push(isolamento);
      return fn(m);
    },
  } as unknown as DataSource;
  const chamadas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  return { service: new EstoqueAdminService(dataSource), query, chamadas, isolamentos, produto };
}

async function recusa(p: Promise<unknown>) {
  const erro = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(erro).toBeInstanceOf(ProblemaException);
  const e = erro as ProblemaException;
  return { status: e.getStatus(), codigo: e.codigo, extensoes: e.extensoes, detail: e.detail };
}

const ajuste = (quantidade: number) => ({ tipo: 'AJUSTE' as const, quantidade, motivo: 'Avaria' });

describe('EstoqueAdminService.registrar', () => {
  it('ENTRADA trava o Produto, grava a Movimentação, atualiza o Estoque e audita CRIACAO', async () => {
    const f = fixture({ estoque: 2, estoque_minimo: 5 });
    const saida = await f.service.registrar(ADMIN, PRODUTO, { tipo: 'ENTRADA', quantidade: 10, motivo: 'Nota de compra 123' });
    expect(saida).toEqual({
      id: MOV, produtoId: PRODUTO, tipo: 'ENTRADA', quantidade: 10, estoqueResultante: 12, motivo: 'Nota de compra 123',
      pedidoId: null, autorId: ADMIN, autorNome: 'Admin', criadoEm: CRIADO.toISOString(),
    });
    expect(f.isolamentos).toEqual(['READ COMMITTED']);
    const ordem = ['FOR UPDATE', 'UPDATE produtos', 'INSERT INTO movimentacoes_estoque', 'INSERT INTO auditoria'];
    const indices = ordem.map((t) => f.query.mock.calls.findIndex(([sql]) => sql.includes(t)));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    expect(indices.every((i) => i >= 0)).toBe(true);
    expect(f.produto!.estoque).toBe(12);
    const [, params] = f.chamadas('INSERT INTO auditoria')[0]!;
    expect(params?.slice(1, 5)).toEqual(['movimentacoes_estoque', MOV, 'CRIACAO', null]);
    expect(JSON.parse(params?.[5] as string)).toEqual({
      produto_id: PRODUTO, tipo: 'ENTRADA', quantidade: 10, estoque_resultante: 12, motivo: 'Nota de compra 123',
    });
    expect(f.chamadas('outbox_eventos')).toHaveLength(0);
  });

  it.each([
    [3, 11],
    [-8, 0],
  ])('AJUSTE de %i aplica sobre o Estoque travado (8 -> %i)', async (quantidade, esperado) => {
    const f = fixture();
    await expect(f.service.registrar(ADMIN, PRODUTO, ajuste(quantidade))).resolves.toMatchObject({ estoqueResultante: esperado });
    expect(f.produto!.estoque).toBe(esperado);
  });

  it('recusa ajuste que deixaria o Estoque negativo com 409 e o Estoque atual, sem gravar nada', async () => {
    const f = fixture();
    const r = await recusa(f.service.registrar(ADMIN, PRODUTO, ajuste(-10)));
    expect(r).toMatchObject({ status: 409, codigo: 'ESTOQUE_INSUFICIENTE', extensoes: { estoqueAtual: 8 } });
    expect(r.detail).toContain('8');
    expect(f.query.mock.calls.filter(([sql]) => /^\s*(INSERT|UPDATE|WITH)/i.test(sql))).toHaveLength(0);
    expect(f.produto!.estoque).toBe(8);
  });

  it('recusa quantidade resultante acima de int4 com erro no campo quantidade', async () => {
    const f = fixture({ estoque: 2_147_483_640, estoque_minimo: 0 });
    const erro = await f.service.registrar(ADMIN, PRODUTO, { tipo: 'ENTRADA', quantidade: 10, motivo: 'Compra' }).then(() => null, (e: unknown) => e);
    expect(erro).toBeInstanceOf(ProblemaException);
    expect((erro as ProblemaException).getResponse()).toMatchObject({
      codigo: 'VALIDACAO_ENTRADA', erros: [{ campo: 'quantidade', ponteiro: '/quantidade' }],
    });
    expect(f.chamadas('UPDATE produtos')).toEqual([]);
    expect(f.chamadas('INSERT INTO movimentacoes_estoque')).toEqual([]);
  });

  it('notifica uma única vez ao cruzar o Estoque Mínimo: 8->5 avisa, 5->4 não, 4->9->5 avisa de novo', async () => {
    const f = fixture();
    const eventos = () => f.chamadas('INSERT INTO outbox_eventos').length;
    await f.service.registrar(ADMIN, PRODUTO, ajuste(-3));
    expect(eventos()).toBe(1);
    await f.service.registrar(ADMIN, PRODUTO, ajuste(-1));
    expect(eventos()).toBe(1);
    await f.service.registrar(ADMIN, PRODUTO, { tipo: 'ENTRADA', quantidade: 5, motivo: 'Nota 9' });
    expect(eventos()).toBe(1);
    await f.service.registrar(ADMIN, PRODUTO, ajuste(-4));
    expect(eventos()).toBe(2);
    const [, params] = f.chamadas('INSERT INTO outbox_eventos')[1]!;
    expect(JSON.parse(params?.[1] as string)).toMatchObject({ nomeProduto: 'Mouse', estoqueAtual: 5, estoqueMinimo: 5 });
  });

  it('responde 404 para Produto inexistente e id malformado', async () => {
    expect(await recusa(fixture(null).service.registrar(ADMIN, PRODUTO, ajuste(1)))).toMatchObject({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' });
    const f = fixture();
    expect(await recusa(f.service.registrar(ADMIN, 'x', ajuste(1)))).toMatchObject({ status: 404 });
    expect(f.query).not.toHaveBeenCalled();
  });
});

describe('EstoqueAdminService.listar', () => {
  it('devolve Estoque atual, Estoque Mínimo e o histórico paginado, sem auditar', async () => {
    const f = fixture({ estoque: 6, estoque_minimo: 5 });
    const saida = await f.service.listar(PRODUTO, { page: 2, size: 10 });
    expect(saida).toEqual({
      produtoId: PRODUTO, estoqueAtual: 6, estoqueMinimo: 5, page: 2, size: 10, total: 21,
      itens: [
        { id: MOV, produtoId: PRODUTO, tipo: 'RESERVA', quantidade: -2, estoqueResultante: 6, motivo: 'Reserva para pedido',
          pedidoId: PEDIDO, autorId: null, autorNome: null, criadoEm: CRIADO.toISOString() },
      ],
    });
    expect(f.isolamentos).toEqual(['REPEATABLE READ']);
    const [sql, params] = f.chamadas('ORDER BY')[0]!;
    expect(sql).toContain('LEFT JOIN usuarios');
    expect(sql).toMatch(/ORDER BY m\.criado_em DESC, m\.id DESC/);
    expect(params).toEqual([PRODUTO, 10, 10]);
    expect(f.chamadas('auditoria')).toHaveLength(0);
  });

  it('responde 404 para Produto inexistente', async () => {
    expect(await recusa(fixture(null).service.listar(PRODUTO, { page: 1, size: 20 }))).toMatchObject({ status: 404 });
  });
});

describe('EstoqueAdminController', () => {
  const sessao = { usuarioId: ADMIN } as never;
  const registrar = jest.fn<EstoqueAdminService['registrar']>().mockResolvedValue({} as never);
  const controller = new EstoqueAdminController({ registrar } as unknown as EstoqueAdminService);

  it.each([
    ['quantidade 0', ajuste(0)],
    ['sem motivo', { tipo: 'AJUSTE', quantidade: -1 }],
    ['motivo em branco', { ...ajuste(-1), motivo: '     ' }],
    ['ENTRADA negativa', { tipo: 'ENTRADA', quantidade: -1, motivo: 'Nota 1' }],
    ['quantidade fracionária', ajuste(1.5)],
    ['quantidade fora do inteiro do banco', ajuste(2 ** 31)],
    ['tipo RESERVA', { ...ajuste(-1), tipo: 'RESERVA' }],
    ['campo extra', { ...ajuste(-1), autorId: ADMIN }],
  ])('recusa %s com 400', (_nome, corpo) => {
    expect(() => controller.registrar(sessao, PRODUTO, corpo)).toThrow(ProblemaException);
    expect(registrar).not.toHaveBeenCalled();
  });

  it('repassa o autor da sessão e o motivo aparado', async () => {
    await controller.registrar(sessao, PRODUTO, { ...ajuste(-1), motivo: '  Avaria  ' });
    expect(registrar).toHaveBeenCalledWith(ADMIN, PRODUTO, { tipo: 'AJUSTE', quantidade: -1, motivo: 'Avaria' });
  });

  it('recusa parâmetro de consulta desconhecido ou size acima de 50', () => {
    expect(() => controller.listar(PRODUTO, { size: '51' })).toThrow(ProblemaException);
    expect(() => controller.listar(PRODUTO, { ordem: 'x' })).toThrow(ProblemaException);
  });
});
