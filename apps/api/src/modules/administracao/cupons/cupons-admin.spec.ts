import { describe, expect, it, jest } from '@jest/globals';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { CuponsAdminController } from './cupons-admin.controller.js';
import { CuponsAdminService } from './cupons-admin.service.js';

const CUPOM = '019a0e30-0000-7000-8000-000000000001';
const ADMIN = '019a0e30-0000-7000-8000-000000000003';
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

const linha = {
  id: CUPOM,
  codigo: 'PROMO10',
  tipo: 'PERCENTUAL',
  valorCentavos: null,
  percentual: 10,
  tetoDescontoCentavos: '5000',
  validoDe: new Date('2026-01-01T00:00:00Z'),
  validoAte: new Date('2027-01-01T00:00:00Z'),
  limiteUsos: 100,
  usos: 3,
  valorMinimoPedidoCentavos: null,
  umUsoPorCliente: false,
  acumulaComPromocao: true,
  ativo: true,
  jaUtilizado: false,
  criadoEm: new Date('2025-12-01T00:00:00Z'),
};
const saidaEsperada = {
  ...linha,
  tetoDescontoCentavos: 5000,
  validoDe: '2026-01-01T00:00:00.000Z',
  validoAte: '2027-01-01T00:00:00.000Z',
  criadoEm: '2025-12-01T00:00:00.000Z',
};
const entrada = {
  codigo: 'PROMO10',
  tipo: 'PERCENTUAL' as const,
  percentual: 10,
  tetoDescontoCentavos: 5000,
  validoDe: '2026-01-01T00:00:00Z',
  validoAte: '2027-01-01T00:00:00Z',
  limiteUsos: 100,
  umUsoPorCliente: false,
  acumulaComPromocao: true,
};
const uso = {
  id: ADMIN,
  pedidoId: CUPOM,
  numeroPedido: '100001',
  clienteId: ADMIN,
  clienteNome: 'Ana',
  descontoCentavos: '500',
  criadoEm: new Date('2026-02-01T00:00:00Z'),
  devolvidoEm: new Date('2026-02-02T00:00:00Z'),
};

/** Cada chave é um trecho de SQL distinto; a primeira que casar responde. */
function fixture(respostas: Record<string, unknown[]> = {}, falha?: Error) {
  const padrao: Record<string, unknown[]> = {
    'INSERT INTO cupons': [{ id: CUPOM }],
    'WHERE codigo = $1::citext': [],
    'FOR UPDATE': [{ id: CUPOM }],
    'AS "totalDevolvidos"': [{ total: 2, totalUsosAtivos: 1, totalDevolvidos: 1 }],
    'JOIN pedidos': [uso, { ...uso, devolvidoEm: null }],
    'count(*)::int AS total FROM cupons': [{ total: 21 }],
    'FROM cupons c': [linha],
    'SELECT id FROM cupons': [{ id: CUPOM }],
  };
  const todas = { ...padrao, ...respostas };
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    const chave = Object.keys(padrao).find((trecho) => sql.includes(trecho));
    return chave ? todas[chave]! : [];
  });
  const m = { query } as unknown as EntityManager;
  const dataSource = {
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
  const service = new CuponsAdminService(dataSource);
  return { service, controller: new CuponsAdminController(service), query, chamadas, auditorias };
}

const usado = { 'FROM cupons c': [{ ...linha, jaUtilizado: true }] };
const sessao = { usuarioId: ADMIN } as never;

async function recusa(acao: () => unknown) {
  const erro = await Promise.resolve()
    .then(acao)
    .then(
      () => undefined,
      (e: unknown) => e,
    );
  expect(erro).toBeInstanceOf(ProblemaException);
  const e = erro as ProblemaException;
  return { status: e.getStatus(), codigo: e.codigo, campos: e.erros.map((c) => c.campo) };
}

const violacaoUq = new QueryFailedError('INSERT', [], Object.assign(new Error('dup'), { code: '23505', constraint: 'uq_cupons_codigo' }));

describe('CuponsAdminService', () => {
  it('lista paginada com filtros, sem auditar', async () => {
    const f = fixture();
    await expect(f.controller.listar({ busca: 'pro', ativo: 'true', page: '2', size: '10' })).resolves.toEqual({
      itens: [saidaEsperada],
      page: 2,
      size: 10,
      total: 21,
    });
    expect(f.chamadas('LIMIT')[0]![1]).toEqual(['pro', true, 10, 10]);
    expect(f.auditorias()).toEqual([]);
  });

  it('detalha e responde 404 para id inexistente ou malformado', async () => {
    await expect(fixture().service.detalhar(CUPOM)).resolves.toEqual(saidaEsperada);
    await expect(recusa(() => fixture({ 'FROM cupons c': [] }).service.detalhar(CUPOM))).resolves.toMatchObject({ status: 404 });
    await expect(recusa(() => fixture().service.detalhar('x'))).resolves.toMatchObject({ status: 404 });
  });

  it('cria e audita CRIACAO', async () => {
    const f = fixture();
    await expect(f.controller.criar(sessao, entrada)).resolves.toEqual(saidaEsperada);
    expect(f.chamadas('INSERT INTO cupons')[0]![1]).toContain(ADMIN);
    expect(f.auditorias()).toEqual([
      expect.objectContaining({ entidade: 'cupons', entidadeId: CUPOM, acao: 'CRIACAO', antes: null }),
    ]);
    expect(f.auditorias()[0]!.depois).toMatchObject({ codigo: 'PROMO10', percentual: 10, valor_centavos: null, ativo: true });
  });

  it.each([
    ['percentual acima de 100', { percentual: 101 }, 'percentual'],
    ['percentual zero', { percentual: 0 }, 'percentual'],
    ['percentual ausente', { percentual: null }, 'percentual'],
    ['valor fixo no percentual', { valorCentavos: 100 }, 'valorCentavos'],
    ['valor fixo zero', { tipo: 'VALOR_FIXO', percentual: null, tetoDescontoCentavos: null, valorCentavos: 0 }, 'valorCentavos'],
    ['valor fixo ausente', { tipo: 'VALOR_FIXO', percentual: null, tetoDescontoCentavos: null }, 'valorCentavos'],
    ['teto no valor fixo', { tipo: 'VALOR_FIXO', percentual: null, valorCentavos: 100 }, 'tetoDescontoCentavos'],
    ['fim antes do início', { validoAte: '2025-01-01T00:00:00Z' }, 'validoAte'],
    ['limite fora do integer', { limiteUsos: 2_147_483_648 }, 'limiteUsos'],
    ['campo extra', { usos: 0 }, ''],
  ])('recusa na criação: %s', async (_nome, troca, campo) => {
    const f = fixture();
    const r = await recusa(() => f.controller.criar(sessao, { ...entrada, ...troca }));
    expect(r).toMatchObject({ status: 400, codigo: 'VALIDACAO_ENTRADA' });
    expect(r.campos).toContain(campo);
    expect(f.query).not.toHaveBeenCalled();
  });

  it('recusa código duplicado visto pela aplicação, sem inserir', async () => {
    const f = fixture({ 'WHERE codigo = $1::citext': [{ id: 'outro' }] });
    await expect(recusa(() => f.controller.criar(sessao, entrada))).resolves.toMatchObject({ status: 409, codigo: 'CUPOM_DUPLICADO' });
    expect(f.chamadas('INSERT')).toEqual([]);
  });

  it('mapeia a violação de uq_cupons_codigo do banco na criação e na alteração', async () => {
    const f = fixture({}, violacaoUq);
    const duplicado = { status: 409, codigo: 'CUPOM_DUPLICADO' };
    await expect(recusa(() => f.controller.criar(sessao, entrada))).resolves.toMatchObject(duplicado);
    await expect(recusa(() => f.controller.atualizar(CUPOM, { codigo: 'OUTRO' }))).resolves.toMatchObject(duplicado);
  });

  it('trava o Cupom antes de conferir os usos', async () => {
    const f = fixture();
    await f.controller.atualizar(CUPOM, { percentual: 20 });
    const sqls = f.query.mock.calls.map(([sql]) => sql);
    const trava = sqls.findIndex((s) => s.includes('FOR UPDATE'));
    expect(trava).toBe(0);
    expect(sqls.findIndex((s) => s.includes('FROM usos_cupom'))).toBeGreaterThan(trava);
  });

  it.each([
    { tipo: 'VALOR_FIXO', valorCentavos: 100 },
    { percentual: 20 },
    { tetoDescontoCentavos: null },
    { codigo: 'NOVO' },
    { valorMinimoPedidoCentavos: 100 },
    { umUsoPorCliente: true },
    { acumulaComPromocao: false },
  ])('Cupom já usado não muda %o', async (corpo) => {
    const f = fixture(usado);
    await expect(recusa(() => f.controller.atualizar(CUPOM, corpo))).resolves.toMatchObject({ status: 409, codigo: 'CUPOM_JA_UTILIZADO' });
    expect(f.chamadas('UPDATE cupons')).toEqual([]);
    expect(f.auditorias()).toEqual([]);
  });

  it('Cupom já usado muda validade e limite, aceitando campos travados reenviados iguais; audita o diff', async () => {
    const f = fixture(usado);
    await f.controller.atualizar(CUPOM, { percentual: 10, codigo: 'PROMO10', validoAte: '2028-01-01T00:00:00-00:00', limiteUsos: 3 });
    expect(f.chamadas('UPDATE cupons')).toHaveLength(1);
    expect(f.auditorias()).toEqual([
      {
        entidade: 'cupons',
        entidadeId: CUPOM,
        acao: 'ALTERACAO',
        antes: { valido_ate: saidaEsperada.validoAte, limite_usos: 100 },
        depois: { valido_ate: '2028-01-01T00:00:00.000Z', limite_usos: 3 },
      },
    ]);
  });

  it('recusa limite menor que os usos atuais', async () => {
    const f = fixture(usado);
    await expect(recusa(() => f.controller.atualizar(CUPOM, { limiteUsos: 2 }))).resolves.toEqual({
      status: 400,
      codigo: 'VALIDACAO_ENTRADA',
      campos: ['limiteUsos'],
    });
    expect(f.chamadas('UPDATE cupons')).toEqual([]);
  });

  it('valida o resultado da alteração, e a troca de tipo limpa os campos do tipo anterior', async () => {
    const r = await recusa(() => fixture().controller.atualizar(CUPOM, { validoAte: '2025-01-01T00:00:00Z' }));
    expect(r).toMatchObject({ status: 400, campos: ['validoAte'] });
    await expect(recusa(() => fixture().controller.atualizar(CUPOM, { tipo: 'VALOR_FIXO' }))).resolves.toMatchObject({
      campos: ['valorCentavos'],
    });
    const f = fixture();
    await f.controller.atualizar(CUPOM, { tipo: 'VALOR_FIXO', valorCentavos: 700 });
    expect(f.auditorias()[0]!.depois).toEqual({ tipo: 'VALOR_FIXO', valor_centavos: 700, percentual: null, teto_desconto_centavos: null });
  });

  it('desativa e reativa auditando a situação; junto de outro campo é ALTERACAO', async () => {
    const f = fixture(usado);
    await f.controller.atualizar(CUPOM, { ativo: false });
    expect(f.auditorias()).toEqual([expect.objectContaining({ acao: 'DESATIVACAO', antes: { ativo: true }, depois: { ativo: false } })]);
    expect(f.chamadas('DELETE')).toEqual([]);
    const g = fixture({ 'FROM cupons c': [{ ...linha, ativo: false }] });
    await g.controller.atualizar(CUPOM, { ativo: true });
    expect(g.auditorias()[0]!.acao).toBe('ATIVACAO');
    const h = fixture();
    await h.controller.atualizar(CUPOM, { ativo: false, limiteUsos: null });
    expect(h.auditorias()[0]!.acao).toBe('ALTERACAO');
  });

  it('alteração sem mudança não grava nem audita; corpo vazio é 400; Cupom inexistente é 404', async () => {
    const f = fixture();
    await expect(f.controller.atualizar(CUPOM, { ativo: true, validoDe: '2025-12-31T21:00:00-03:00' })).resolves.toEqual(saidaEsperada);
    expect(f.chamadas('UPDATE cupons')).toEqual([]);
    expect(f.auditorias()).toEqual([]);
    await expect(recusa(() => f.controller.atualizar(CUPOM, {}))).resolves.toMatchObject({ status: 400 });
    await expect(recusa(() => fixture({ 'FOR UPDATE': [] }).controller.atualizar(CUPOM, { ativo: false }))).resolves.toMatchObject({ status: 404 });
  });

  it('lista usos e devoluções com os totais', async () => {
    const f = fixture();
    const base = { ...uso, numeroPedido: 100001, descontoCentavos: 500, criadoEm: '2026-02-01T00:00:00.000Z' };
    await expect(f.controller.listarUsos(CUPOM, {})).resolves.toEqual({
      totalUsosAtivos: 1,
      totalDevolvidos: 1,
      itens: [{ ...base, devolvidoEm: '2026-02-02T00:00:00.000Z' }, { ...base, devolvidoEm: null }],
      page: 1,
      size: 20,
      total: 2,
    });
    expect(f.auditorias()).toEqual([]);
    await expect(recusa(() => fixture({ 'SELECT id FROM cupons': [] }).controller.listarUsos(CUPOM, {}))).resolves.toMatchObject({ status: 404 });
  });
});
