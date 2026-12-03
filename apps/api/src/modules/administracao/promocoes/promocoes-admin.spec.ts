import { describe, expect, it, jest } from '@jest/globals';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { PromocoesAdminController } from './promocoes-admin.controller.js';
import { PromocoesAdminService } from './promocoes-admin.service.js';

const PRODUTO = '019a0e30-0000-7000-8000-000000000001';
const PROMO = '019a0e30-0000-7000-8000-000000000002';
const ADMIN = '019a0e30-0000-7000-8000-000000000003';
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

const linha = {
  id: PROMO,
  produto_id: PRODUTO,
  preco_promocional_centavos: '15000',
  inicio_em: new Date('2026-01-01T00:00:00Z'),
  fim_em: new Date('2027-01-01T00:00:00Z'),
  criado_em: new Date('2025-12-01T00:00:00Z'),
  vigente: true,
};
const saidaEsperada = {
  id: PROMO,
  produtoId: PRODUTO,
  precoPromocionalCentavos: 15000,
  inicioEm: '2026-01-01T00:00:00.000Z',
  fimEm: '2027-01-01T00:00:00.000Z',
  vigente: true,
  criadaEm: '2025-12-01T00:00:00.000Z',
};
const conflitante = { id: PROMO, inicioEm: saidaEsperada.inicioEm, fimEm: saidaEsperada.fimEm, precoPromocionalCentavos: 15000 };
const entrada = { precoPromocionalCentavos: 15000, inicioEm: '2026-01-01T00:00:00Z', fimEm: '2027-01-01T00:00:00Z' };

/** Cada chave é um trecho de SQL distinto; a primeira que casar responde. */
function fixture(respostas: Record<string, unknown[]> = {}, falha?: Error) {
  const padrao: Record<string, unknown[]> = {
    'FROM produtos WHERE': [{ preco_centavos: '20000' }],
    'INSERT INTO promocoes': [linha],
    'tstzrange($2': [],
    'FOR UPDATE': [linha],
    'UPDATE promocoes': [{ ...linha, fim_em: new Date('2026-06-01T00:00:00Z'), vigente: false }],
    'count(*)::int': [{ total: 21 }],
    'ORDER BY inicio_em DESC': [linha],
  };
  const todas = { ...padrao, ...respostas };
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    const chave = Object.keys(padrao).find((trecho) => sql.includes(trecho));
    return chave ? todas[chave]! : [];
  });
  const fora = jest.fn<Query>().mockResolvedValue([linha]);
  const m = { query } as unknown as EntityManager;
  const dataSource = {
    query: fora,
    transaction: async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => {
      if (falha) throw falha;
      return fn(m);
    },
  } as unknown as DataSource;
  const chamadas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  const auditorias = () =>
    chamadas('INSERT INTO auditoria').map(([, p]) => {
      const [, entidade, entidadeId, acao, antes, depois] = p as Array<string | null>;
      return { entidade, entidadeId, acao, antes: JSON.parse(antes ?? 'null'), depois: JSON.parse(depois ?? 'null') };
    });
  return { service: new PromocoesAdminService(dataSource), query, fora, chamadas, auditorias };
}

async function recusa(p: Promise<unknown>) {
  const erro = await p.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(erro).toBeInstanceOf(ProblemaException);
  const e = erro as ProblemaException;
  return { status: e.getStatus(), codigo: e.codigo, campos: e.erros.map((c) => c.campo), extensoes: e.extensoes };
}

const colunas = {
  produto_id: PRODUTO,
  preco_promocional_centavos: 15000,
  inicio_em: saidaEsperada.inicioEm,
  fim_em: saidaEsperada.fimEm,
};

describe('PromocoesAdminService', () => {
  it('lista paginada no formato do contrato, sem auditar', async () => {
    const f = fixture();
    await expect(f.service.listar(PRODUTO, { page: 2, size: 10 })).resolves.toEqual({ itens: [saidaEsperada], page: 2, size: 10, total: 21 });
    expect(f.chamadas('ORDER BY inicio_em DESC')[0]![1]).toEqual([PRODUTO, 10, 10]);
    expect(f.auditorias()).toEqual([]);
  });

  it('cria travando o Produto e audita CRIACAO', async () => {
    const f = fixture();
    await expect(f.service.criar(ADMIN, PRODUTO, entrada)).resolves.toEqual(saidaEsperada);
    expect(f.chamadas('FROM produtos WHERE')[0]![0]).toContain('FOR UPDATE');
    expect(f.chamadas('INSERT INTO promocoes')[0]![1]).toEqual([PRODUTO, 15000, entrada.inicioEm, entrada.fimEm, ADMIN]);
    expect(f.auditorias()).toEqual([{ entidade: 'promocoes', entidadeId: PROMO, acao: 'CRIACAO', antes: null, depois: colunas }]);
  });

  it.each([
    ['preço igual ao do Produto', { ...entrada, precoPromocionalCentavos: 20000 }, 'precoPromocionalCentavos'],
    ['fim igual ao início', { ...entrada, fimEm: entrada.inicioEm }, 'fimEm'],
    ['fim antes do início', { ...entrada, fimEm: '2025-01-01T00:00:00Z' }, 'fimEm'],
  ])('recusa %s com 422', async (_nome, corpo, campo) => {
    const f = fixture();
    expect(await recusa(f.service.criar(ADMIN, PRODUTO, corpo))).toMatchObject({ status: 422, codigo: 'PRECO_PROMOCIONAL_INVALIDO', campos: [campo] });
    expect(f.chamadas('INSERT')).toEqual([]);
  });

  it('recusa sobreposição com 409 mostrando a Promoção em conflito', async () => {
    const f = fixture({ 'tstzrange($2': [linha] });
    expect(await recusa(f.service.criar(ADMIN, PRODUTO, entrada))).toMatchObject({
      status: 409,
      codigo: 'PROMOCAO_SOBREPOSTA',
      extensoes: { promocaoConflitante: conflitante },
    });
    expect(f.chamadas('INSERT')).toEqual([]);
  });

  it('mapeia o 23P01 do EXCLUDE para o mesmo 409, consultando fora da transação abortada', async () => {
    const f = fixture({}, new QueryFailedError('INSERT', [], Object.assign(new Error('x'), { code: '23P01' })));
    expect(await recusa(f.service.criar(ADMIN, PRODUTO, entrada))).toMatchObject({
      status: 409,
      codigo: 'PROMOCAO_SOBREPOSTA',
      extensoes: { promocaoConflitante: conflitante },
    });
    expect(f.fora).toHaveBeenCalledTimes(1);
  });

  it('repassa outros erros do banco', async () => {
    const erro = new QueryFailedError('INSERT', [], Object.assign(new Error('x'), { code: '23503' }));
    await expect(fixture({}, erro).service.criar(ADMIN, PRODUTO, entrada)).rejects.toBe(erro);
  });

  it('encerra a vigente e audita o fim antes e depois', async () => {
    const f = fixture();
    const fim = '2026-06-01T00:00:00.000Z';
    await expect(f.service.encerrar(PROMO)).resolves.toEqual({ ...saidaEsperada, fimEm: fim, vigente: false });
    expect(f.chamadas('UPDATE promocoes')[0]![0]).toMatch(/^WITH[\s\S]*fim_em = GREATEST\(clock_timestamp\(\), inicio_em \+ interval '1 microsecond'\)/);
    expect(f.auditorias()).toEqual([
      { entidade: 'promocoes', entidadeId: PROMO, acao: 'ALTERACAO', antes: { fim_em: saidaEsperada.fimEm }, depois: { fim_em: fim } },
    ]);
  });

  it('força vigente=false na resposta quando o fim em clock_timestamp fica após now() da transação', async () => {
    const fimDepoisDoInicioDaTransacao = '2026-06-01T00:00:00.000001Z';
    const f = fixture({ 'UPDATE promocoes': [{ ...linha, fim_em: fimDepoisDoInicioDaTransacao, vigente: true }] });
    await expect(f.service.encerrar(PROMO)).resolves.toMatchObject({ vigente: false });
  });

  it('recusa encerrar Promoção que não está vigente', async () => {
    const f = fixture({ 'FOR UPDATE': [{ ...linha, vigente: false }] });
    expect(await recusa(f.service.encerrar(PROMO))).toMatchObject({ status: 409, codigo: 'PROMOCAO_NAO_VIGENTE' });
    expect(f.chamadas('UPDATE promocoes')).toEqual([]);
    expect(f.auditorias()).toEqual([]);
  });

  it('exclui a futura e audita EXCLUSAO', async () => {
    const f = fixture({ 'FOR UPDATE': [{ ...linha, iniciada: false }] });
    await f.service.excluir(PROMO);
    expect(f.chamadas('DELETE FROM promocoes')).toHaveLength(1);
    expect(f.auditorias()).toEqual([{ entidade: 'promocoes', entidadeId: PROMO, acao: 'EXCLUSAO', antes: colunas, depois: null }]);
  });

  it('recusa excluir Promoção já iniciada', async () => {
    const f = fixture({ 'FOR UPDATE': [{ ...linha, iniciada: true }] });
    expect(await recusa(f.service.excluir(PROMO))).toMatchObject({ status: 409, codigo: 'PROMOCAO_JA_INICIADA' });
    expect(f.chamadas('DELETE')).toEqual([]);
    expect(f.auditorias()).toEqual([]);
  });

  it('responde 404 para Produto ou Promoção inexistente e id malformado', async () => {
    const vazio = () => fixture({ 'FROM produtos WHERE': [], 'FOR UPDATE': [] }).service;
    const naoEncontrado = { status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
    for (const p of [
      vazio().listar(PRODUTO, { page: 1, size: 20 }),
      vazio().criar(ADMIN, PRODUTO, entrada),
      vazio().encerrar(PROMO),
      vazio().excluir(PROMO),
      fixture().service.listar('x', { page: 1, size: 20 }),
      fixture().service.criar(ADMIN, 'x', entrada),
      fixture().service.encerrar('x'),
      fixture().service.excluir('x'),
    ])
      expect(await recusa(p)).toMatchObject(naoEncontrado);
  });
});

describe('PromocoesAdminController', () => {
  const sessao = { usuarioId: ADMIN } as never;
  const controller = new PromocoesAdminController({} as PromocoesAdminService);

  it.each([
    ['campo extra', { ...entrada, produtoId: PRODUTO }],
    ['preço zero', { ...entrada, precoPromocionalCentavos: 0 }],
    ['data sem fuso', { ...entrada, inicioEm: '2026-01-01T00:00:00' }],
  ])('recusa %s com 400', (_nome, corpo) => {
    expect(() => controller.criar(sessao, PRODUTO, corpo)).toThrow(ProblemaException);
  });

  it('recusa parâmetro de consulta desconhecido', () => {
    expect(() => controller.listar(PRODUTO, { size: '51' })).toThrow(ProblemaException);
    expect(() => controller.listar(PRODUTO, { ordem: 'x' })).toThrow(ProblemaException);
  });
});
