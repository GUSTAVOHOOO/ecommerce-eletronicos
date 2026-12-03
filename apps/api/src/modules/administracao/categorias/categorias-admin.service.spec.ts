import { describe, expect, it, jest } from '@jest/globals';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { CategoriasAdminController } from './categorias-admin.controller.js';
import { CategoriasAdminService } from './categorias-admin.service.js';

const RAIZ = '019a0e10-0000-7000-8000-000000000001';
const SUB = '019a0e10-0000-7000-8000-000000000002';
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;
type Linha = Record<string, unknown>;

const linha = (extra: Linha): Linha => ({
  id: RAIZ,
  categoria_pai_id: null,
  nivel: 1,
  nome: 'Áudio',
  slug: 'audio',
  ordem: 0,
  total_produtos: 0,
  ...extra,
});

function violacao(code: string) {
  const erro = new QueryFailedError('SQL', [], new Error('x'));
  (erro as unknown as { driverError: { code: string } }).driverError = { code };
  return erro;
}

/** `respostas` troca o resultado por trecho de SQL; um Error lançado simula a violação do banco. */
function fixture(respostas: Record<string, unknown> = {}) {
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    for (const [trecho, r] of Object.entries(respostas)) {
      if (!sql.includes(trecho)) continue;
      if (r instanceof Error) throw r;
      return r as unknown[];
    }
    return [];
  });
  const m = { query } as unknown as EntityManager;
  const dataSource = {
    query: (sql: string, p?: unknown[]) => query(sql, p),
    transaction: async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(m),
  } as unknown as DataSource;
  const auditorias = () =>
    query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO auditoria')).map(([, p]) => p as unknown[]);
  return { service: new CategoriasAdminService(dataSource), query, auditorias };
}

async function codigoDe(promessa: Promise<unknown>) {
  const erro = (await promessa.catch((e: unknown) => e)) as ProblemaException;
  expect(erro).toBeInstanceOf(ProblemaException);
  return { status: erro.getStatus(), codigo: erro.codigo, extensoes: erro.extensoes };
}

describe('CategoriasAdminService', () => {
  it('lista a árvore com contagem por Subcategoria, somada na Categoria, incluindo vazias', async () => {
    const { service } = fixture({
      'FROM categorias': [
        linha({}),
        linha({ id: SUB, categoria_pai_id: RAIZ, nivel: 2, nome: 'Fones', slug: 'fones', total_produtos: 3 }),
        linha({ id: 'c2', nome: 'Vazia', slug: 'vazia', ordem: 1 }),
      ],
    });
    const { itens } = await service.listar();
    expect(itens.map((i) => [i.id, i.totalProdutos, i.subcategorias.length])).toEqual([
      [RAIZ, 3, 1],
      ['c2', 0, 0],
    ]);
    expect(itens[0]!.subcategorias[0]).toEqual({
      id: SUB,
      categoriaPaiId: RAIZ,
      nivel: 2,
      nome: 'Fones',
      slug: 'fones',
      ordem: 0,
      totalProdutos: 3,
    });
  });

  it('cria Categoria de nível 1 e audita CRIACAO sem antes', async () => {
    const { service, auditorias } = fixture({
      'INSERT INTO categorias': [{ id: RAIZ }],
      'FROM categorias': [linha({})],
    });
    const saida = await service.criar({ nome: ' Áudio e Vídeo ' });
    expect(saida.id).toBe(RAIZ);
    const [a] = auditorias();
    expect(a![1]).toBe('categorias');
    expect(a![3]).toBe('CRIACAO');
    expect(a![4]).toBeNull();
    expect(JSON.parse(a![5] as string)).toMatchObject({ nome: 'Áudio e Vídeo', slug: 'audio-e-video' });
  });

  it('recusa Subcategoria dentro de Subcategoria (422) e pai inexistente (404), sem gravar', async () => {
    const nivel2 = fixture({ 'WHERE id = $1': [{ id: SUB, nivel: 2 }] });
    expect(await codigoDe(nivel2.service.criar({ nome: 'Neta', categoriaPaiId: SUB }))).toMatchObject({
      status: 422,
      codigo: 'HIERARQUIA_CATEGORIA_INVALIDA',
    });
    const ausente = fixture();
    expect(await codigoDe(ausente.service.criar({ nome: 'Filha', categoriaPaiId: RAIZ }))).toMatchObject({
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
    });
    expect(nivel2.auditorias()).toEqual([]);
    expect(ausente.auditorias()).toEqual([]);
  });

  it('mapeia a violação de unicidade do banco (corrida) para CATEGORIA_DUPLICADA 409, na criação e na renomeação', async () => {
    const criar = fixture({ 'INSERT INTO categorias': violacao('23505') });
    expect(await codigoDe(criar.service.criar({ nome: 'audio' }))).toMatchObject({
      status: 409,
      codigo: 'CATEGORIA_DUPLICADA',
    });
    const renomear = fixture({ 'FOR UPDATE': [linha({})], 'UPDATE categorias': violacao('23505') });
    expect(await codigoDe(renomear.service.atualizar(RAIZ, { nome: 'Vídeo' }))).toMatchObject({
      status: 409,
      codigo: 'CATEGORIA_DUPLICADA',
    });
    expect(criar.auditorias()).toEqual([]);
    expect(renomear.auditorias()).toEqual([]);
  });

  it('renomeia e reordena, audita só as colunas alteradas e mantém o slug', async () => {
    const { service, query, auditorias } = fixture({
      'FOR UPDATE': [linha({})],
      'FROM categorias': [linha({ nome: 'Som', ordem: 5 })],
    });
    await service.atualizar(RAIZ, { nome: 'Som', ordem: 5 });
    const update = query.mock.calls.find(([sql]) => sql.includes('UPDATE categorias'))!;
    expect(update[0]).not.toContain('slug');
    const [a] = auditorias();
    expect(a![3]).toBe('ALTERACAO');
    expect(JSON.parse(a![4] as string)).toEqual({ nome: 'Áudio', ordem: 0 });
    expect(JSON.parse(a![5] as string)).toEqual({ nome: 'Som', ordem: 5 });
  });

  it('atualizar Categoria inexistente responde 404', async () => {
    const { service } = fixture();
    expect(await codigoDe(service.atualizar(RAIZ, { ordem: 1 }))).toMatchObject({
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
    });
  });

  it('id malformado em exclusão responde 404 sem consultar banco', async () => {
    const { service, query } = fixture();
    expect(await codigoDe(service.excluir('abc'))).toMatchObject({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' });
    expect(query).not.toHaveBeenCalled();
  });

  it('atualização sem mudança efetiva não atualiza nem audita', async () => {
    const { service, query, auditorias } = fixture({ 'FOR UPDATE': [linha({})], 'FROM categorias': [linha({})] });
    await service.atualizar(RAIZ, {});
    expect(query.mock.calls.some(([sql]) => sql.includes('UPDATE categorias'))).toBe(false);
    expect(auditorias()).toEqual([]);
  });

  it('rejeita ordem acima do limite int4 no schema de entrada', () => {
    const controller = new CategoriasAdminController({ criar: jest.fn() } as unknown as CategoriasAdminService);
    expect(() => controller.criar({ nome: 'Áudio', ordem: 2_147_483_648 })).toThrow(ProblemaException);
  });

  it('exclusão de Categoria com Subcategoria ou Produto (inclusive Desativado) responde CATEGORIA_NAO_VAZIA com as contagens', async () => {
    const { service, query, auditorias } = fixture({
      'FOR UPDATE': [linha({})],
      total_subcategorias: [{ total_subcategorias: 2, total_produtos: 4 }],
    });
    const r = await codigoDe(service.excluir(RAIZ));
    expect(r).toMatchObject({
      status: 409,
      codigo: 'CATEGORIA_NAO_VAZIA',
      extensoes: { totalSubcategorias: 2, totalProdutos: 4 },
    });
    expect(query.mock.calls.some(([sql]) => sql.includes('DELETE'))).toBe(false);
    expect(auditorias()).toEqual([]);
    const sqlContagem = query.mock.calls.find(([sql]) => sql.includes('total_subcategorias'))?.[0] ?? '';
    expect(sqlContagem).toContain('JOIN categorias c ON c.id = p.categoria_id');
    expect(sqlContagem).toContain('p.categoria_id = $1 OR c.categoria_pai_id = $1');
  });

  it('exclui vazia, audita EXCLUSAO sem depois e trata a FK da corrida como não vazia', async () => {
    const ok = fixture({
      'FOR UPDATE': [linha({})],
      total_subcategorias: [{ total_subcategorias: 0, total_produtos: 0 }],
    });
    await ok.service.excluir(RAIZ);
    const [a] = ok.auditorias();
    expect([a![3], a![5]]).toEqual(['EXCLUSAO', null]);
    expect(JSON.parse(a![4] as string)).toMatchObject({ nome: 'Áudio' });

    let contagens = 0;
    const corrida = fixture();
    corrida.query.mockImplementation(async (sql) => {
      if (sql.includes('FOR UPDATE')) return [linha({})];
      if (sql.includes('total_subcategorias')) {
        return [{ total_subcategorias: 0, total_produtos: contagens++ ? 1 : 0 }];
      }
      if (sql.includes('DELETE FROM categorias')) throw violacao('23503');
      return [];
    });
    expect(await codigoDe(corrida.service.excluir(RAIZ))).toMatchObject({
      status: 409,
      codigo: 'CATEGORIA_NAO_VAZIA',
    });
    expect(corrida.auditorias()).toEqual([]);
  });

  it('excluir Categoria inexistente responde 404', async () => {
    const { service } = fixture();
    expect(await codigoDe(service.excluir(RAIZ))).toMatchObject({ status: 404 });
  });
});
