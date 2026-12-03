import { describe, expect, it, jest } from '@jest/globals';
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { ConfiguracoesAdminController, FreteAdminController } from './frete-admin.controller.js';
import { FreteAdminModule } from './frete-admin.module.js';
import { FreteAdminService } from './frete-admin.service.js';

const REGIAO = '019a0e50-0000-7000-8000-000000000001';
const CONFIG = '019a0e50-0000-7000-8000-000000000002';
const ADMIN = '019a0e50-0000-7000-8000-000000000003';
const FAIXA = '019a0e50-0000-7000-8000-000000000004';
const sessao = { usuarioId: ADMIN } as never;
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

const faixa = (pesoMinGramas: number, pesoMaxGramas: number | null, valorCentavos = 1000) => ({
  pesoMinGramas,
  pesoMaxGramas,
  valorCentavos,
});
const linhaFaixa = { id: FAIXA, regiao_frete_id: REGIAO, peso_min_gramas: 0, peso_max_gramas: null, valor_centavos: '1500' };
const linhaConfig = {
  id: CONFIG,
  frete_gratis_acima_de_centavos: '29900',
  max_unidades_por_produto: 5,
  max_pedidos_aguardando: 3,
  parcela_minima_centavos: '5000',
  atualizado_em: new Date('2026-01-01T00:00:00Z'),
};
const config = { freteGratisAcimaDeCentavos: 29900, maxUnidadesPorProduto: 5, maxPedidosAguardando: 3, parcelaMinimaCentavos: 5000 };

/** Cada chave é um trecho de SQL; a primeira que casar responde. */
function fixture(respostas: Record<string, unknown[]> = {}, falha?: Error) {
  const padrao: Record<string, unknown[]> = {
    'UPDATE configuracoes_loja': [{ ...linhaConfig, parcela_minima_centavos: '6000' }],
    'FROM configuracoes_loja': [linhaConfig],
    'FROM regioes_frete': [{ id: REGIAO, digito_cep: '6', prazo_entrega_dias_uteis: 9 }],
    'INSERT INTO faixas_frete': [],
    'FROM faixas_frete': [linhaFaixa],
  };
  const todas = { ...padrao, ...respostas };
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (falha && sql.includes('INSERT INTO faixas_frete')) throw falha;
    const chave = Object.keys(padrao).find((trecho) => sql.includes(trecho));
    return chave ? todas[chave]! : [];
  });
  const m = { query } as unknown as EntityManager;
  const transaction = async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(m);
  const service = new FreteAdminService({ query, transaction } as unknown as DataSource);
  const chamadas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  const auditorias = () =>
    chamadas('INSERT INTO auditoria').map(([, p]) => {
      const [, entidade, entidadeId, acao, antes, depois] = p as Array<string | null>;
      return { entidade, entidadeId, acao, antes: JSON.parse(antes ?? 'null'), depois: JSON.parse(depois ?? 'null') };
    });
  const frete = new FreteAdminController(service);
  return { frete, configuracoes: new ConfiguracoesAdminController(service), query, chamadas, auditorias };
}

async function recusa(fn: () => unknown) {
  const erro = await Promise.resolve()
    .then(fn)
    .then(
      () => undefined,
      (e: unknown) => e,
    );
  expect(erro).toBeInstanceOf(ProblemaException);
  const e = erro as ProblemaException;
  return { status: e.getStatus(), codigo: e.codigo, ponteiros: e.erros.map((c) => c.ponteiro) };
}

const valida = { prazoEntregaDiasUteis: 3, faixas: [faixa(0, null)] };

describe('Regiões de Frete no painel (UC-ADM-06)', () => {
  it('registra os dois controllers', () => {
    expect(Reflect.getMetadata('controllers', FreteAdminModule)).toEqual([FreteAdminController, ConfiguracoesAdminController]);
  });

  it('lista as Regiões com as suas faixas', async () => {
    await expect(fixture().frete.listar()).resolves.toEqual({
      itens: [{ id: REGIAO, digitoCep: '6', prazoEntregaDiasUteis: 9, faixas: [{ id: FAIXA, ...faixa(0, null, 1500) }] }],
    });
  });

  it.each([
    ['não começa em 0 g', [faixa(1, null)], ['/faixas/0/pesoMinGramas']],
    ['tem buraco', [faixa(0, 100), faixa(101, null)], ['/faixas/1/pesoMinGramas']],
    ['tem sobreposição', [faixa(0, 100), faixa(99, null)], ['/faixas/1/pesoMinGramas']],
    ['tem faixa que engloba as seguintes', [faixa(0, 100), faixa(10, 20), faixa(100, null)], ['/faixas/1/pesoMinGramas']],
    ['tem a última fechada', [faixa(0, 100), faixa(100, 200)], ['/faixas/1/pesoMaxGramas']],
    ['tem faixa aberta antes da última', [faixa(0, null), faixa(100, null)], ['/faixas/0/pesoMaxGramas', '/faixas/1/pesoMinGramas']],
    ['tem limite que não passa do inferior', [faixa(0, 100), faixa(100, 100), faixa(100, null)], ['/faixas/1/pesoMaxGramas']],
    ['vem fora de ordem com buraco (índice enviado)', [faixa(200, null), faixa(0, 100)], ['/faixas/0/pesoMinGramas']],
  ])('3a: recusa quando %s, sem tocar no banco', async (_n, faixas, ponteiros) => {
    const f = fixture();
    await expect(recusa(() => f.frete.atualizar('6', { ...valida, faixas }))).resolves.toEqual({
      status: 422,
      codigo: 'FAIXAS_FRETE_INVALIDAS',
      ponteiros,
    });
    expect(f.query).not.toHaveBeenCalled();
  });

  it.each([
    ['campo extra', '6', { ...valida, x: 1 }],
    ['prazo zero', '6', { ...valida, prazoEntregaDiasUteis: 0 }],
    ['sem faixas', '6', { ...valida, faixas: [] }],
    ['valor negativo', '6', { ...valida, faixas: [faixa(0, null, -1)] }],
    ['dígito inválido', '10', valida],
  ])('400 no schema: %s', async (_n, digito, corpo) => {
    await expect(recusa(() => fixture().frete.atualizar(digito, corpo))).resolves.toMatchObject({
      status: 400,
      codigo: 'VALIDACAO_ENTRADA',
    });
  });

  it('substitui prazo e faixas com a Região travada e audita antes/depois', async () => {
    const f = fixture();
    await f.frete.atualizar('6', { prazoEntregaDiasUteis: 3, faixas: [faixa(500, null, 3000), faixa(0, 500, 2000)] });
    const sqls = f.query.mock.calls.map(([sql]) => sql);
    expect(sqls[0]).toMatch(/FROM regioes_frete[\s\S]*FOR UPDATE/);
    expect(f.chamadas('UPDATE regioes_frete')[0]![1]).toEqual([REGIAO, 3]);
    const posicao = (trecho: string) => sqls.findIndex((s) => s.includes(trecho));
    expect(posicao('DELETE FROM faixas_frete')).toBeLessThan(posicao('INSERT INTO faixas_frete'));
    const gravadas = [
      { peso_min_gramas: 0, peso_max_gramas: 500, valor_centavos: 2000 },
      { peso_min_gramas: 500, peso_max_gramas: null, valor_centavos: 3000 },
    ];
    expect(JSON.parse(f.chamadas('INSERT INTO faixas_frete')[0]![1]![1] as string)).toEqual(gravadas);
    expect(f.auditorias()).toEqual([
      {
        entidade: 'regioes_frete',
        entidadeId: REGIAO,
        acao: 'ALTERACAO',
        antes: { prazo_entrega_dias_uteis: 9, faixas: [{ peso_min_gramas: 0, peso_max_gramas: null, valor_centavos: 1500 }] },
        depois: { prazo_entrega_dias_uteis: 3, faixas: gravadas },
      },
    ]);
  });

  it('PUT sem mudança não grava nem audita', async () => {
    const f = fixture();
    await f.frete.atualizar('6', { prazoEntregaDiasUteis: 9, faixas: [faixa(0, null, 1500)] });
    expect(f.chamadas('DELETE FROM faixas_frete')).toHaveLength(0);
    expect(f.auditorias()).toEqual([]);
  });

  it('404 quando a Região não existe', async () => {
    const f = fixture({ 'FROM regioes_frete': [] });
    await expect(recusa(() => f.frete.atualizar('6', valida))).resolves.toMatchObject({ status: 404 });
  });

  it.each([
    { code: '23P01', constraint: 'ex_faixas_sem_sobreposicao' },
    { code: '23505', constraint: 'uq_faixas_ultima' },
  ])('violação $constraint do banco vira FAIXAS_FRETE_INVALIDAS', async (driver) => {
    const f = fixture({}, new QueryFailedError('INSERT', [], Object.assign(new Error('x'), driver)));
    await expect(recusa(() => f.frete.atualizar('6', valida))).resolves.toEqual({
      status: 422,
      codigo: 'FAIXAS_FRETE_INVALIDAS',
      ponteiros: ['/faixas'],
    });
  });
});

describe('Configurações da loja no painel (UC-ADM-06)', () => {
  const saida = { ...config, atualizadoEm: '2026-01-01T00:00:00.000Z' };

  it('lê os valores do banco a cada chamada', async () => {
    const f = fixture();
    await expect(f.configuracoes.obter()).resolves.toEqual(saida);
    await f.configuracoes.obter();
    expect(f.chamadas('FROM configuracoes_loja')).toHaveLength(2);
  });

  it('6a: 400 apontando cada campo zero ou negativo; campo extra e acima do máximo também', async () => {
    const f = fixture();
    const corpo = { freteGratisAcimaDeCentavos: 0, maxUnidadesPorProduto: -1, maxPedidosAguardando: 0, parcelaMinimaCentavos: 0 };
    await expect(recusa(() => f.configuracoes.atualizar(sessao, corpo))).resolves.toEqual({
      status: 400,
      codigo: 'VALIDACAO_ENTRADA',
      ponteiros: Object.keys(corpo).map((c) => `/${c}`),
    });
    for (const invalido of [{ ...config, x: 1 }, { ...config, maxUnidadesPorProduto: 101 }])
      await expect(recusa(() => f.configuracoes.atualizar(sessao, invalido))).resolves.toMatchObject({ status: 400 });
    expect(f.query).not.toHaveBeenCalled();
  });

  it('grava com o Administrador e audita só o que mudou', async () => {
    const f = fixture();
    await expect(f.configuracoes.atualizar(sessao, { ...config, parcelaMinimaCentavos: 6000 })).resolves.toEqual({
      ...saida,
      parcelaMinimaCentavos: 6000,
    });
    expect(f.chamadas('UPDATE configuracoes_loja')[0]![1]).toEqual([CONFIG, 29900, 5, 3, 6000, ADMIN]);
    expect(f.auditorias()).toEqual([
      {
        entidade: 'configuracoes_loja',
        entidadeId: CONFIG,
        acao: 'ALTERACAO',
        antes: { parcela_minima_centavos: 5000 },
        depois: { parcela_minima_centavos: 6000 },
      },
    ]);
  });

  it('PUT sem mudança não grava nem audita', async () => {
    const f = fixture();
    await expect(f.configuracoes.atualizar(sessao, config)).resolves.toEqual(saida);
    expect(f.chamadas('UPDATE configuracoes_loja')).toHaveLength(0);
    expect(f.auditorias()).toEqual([]);
  });
});
