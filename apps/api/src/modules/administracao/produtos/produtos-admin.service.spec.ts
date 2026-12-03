import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import type { CriarProduto } from './produtos-admin.controller.js';
import { ProdutosAdminService } from './produtos-admin.service.js';

const ID = '019a0e10-0000-7000-8000-000000000001';
const SUB = '019a0e10-0000-7000-8000-000000000002';
const OUTRA = '019a0e10-0000-7000-8000-000000000003';
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;
type Linha = Record<string, unknown>;

const produto: Linha = {
  id: ID,
  nome: 'Fone X',
  slug: 'fone-x',
  marca: 'Acme',
  descricao: 'Bom fone.',
  categoriaId: OUTRA,
  categoriaNome: 'Áudio',
  subcategoriaId: SUB,
  subcategoriaNome: 'Fones',
  precoCentavos: '19900',
  pesoGramas: 300,
  estoque: 3,
  estoqueMinimo: 5,
  garantiaContratualMeses: null,
  ativo: false,
  notaMedia: '4.50',
  totalAvaliacoes: 2,
  promocaoId: null,
  precoPromocionalCentavos: null,
  inicioEm: null,
  fimEm: null,
  imagens: [],
  especificacoes: [{ nome: 'Cor', valor: 'Preto', ordem: 0 }],
  criadoEm: new Date('2026-01-01T00:00:00Z'),
  atualizadoEm: '2026-01-02T00:00:00Z',
};

const colunas: Linha = {
  categoria_id: SUB,
  nome: 'Fone X',
  marca: 'Acme',
  descricao: 'Bom fone.',
  preco_centavos: '19900',
  peso_gramas: 300,
  estoque_minimo: 5,
  garantia_contratual_meses: null,
  ativo: false,
};

const entrada: CriarProduto = {
  nome: 'Fone X',
  marca: 'Acme',
  descricao: 'Bom fone.',
  precoCentavos: 19900,
  categoriaId: SUB,
  pesoGramas: 300,
};

/** Cada chave é um trecho de SQL distinto; a primeira que casar responde. */
function fixture(respostas: Record<string, unknown[]> = {}) {
  const padrao: Record<string, unknown[]> = {
    'FROM categorias WHERE': [{ nivel: 2 }],
    'INSERT INTO produtos': [{ id: ID }],
    'FOR UPDATE': [colunas],
    'SELECT 1 FROM promocoes': [],
    'count(*)::int AS total FROM imagens_produto': [{ total: 1 }],
    'SELECT nome, valor, ordem FROM especificacoes_produto': [{ nome: 'Cor', valor: 'Preto', ordem: 0 }],
    'count(*)::int AS total FROM produtos': [{ total: 41 }],
    'AS "subcategoriaNome"': [produto],
  };
  const todas = { ...padrao, ...respostas };
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    const chave = Object.keys(padrao).find((trecho) => sql.includes(trecho));
    return chave ? todas[chave]! : [];
  });
  const m = { query } as unknown as EntityManager;
  const dataSource = {
    transaction: async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(m),
  } as unknown as DataSource;
  const chamadas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  const auditorias = () =>
    chamadas('INSERT INTO auditoria').map(([, p]) => {
      const [, entidade, entidadeId, acao, antes, depois] = p as Array<string | null>;
      return { entidade, entidadeId, acao, antes: JSON.parse(antes ?? 'null'), depois: JSON.parse(depois ?? 'null') };
    });
  return { service: new ProdutosAdminService(dataSource), query, chamadas, auditorias };
}

async function codigoDe(promessa: Promise<unknown>) {
  const erro = (await promessa.catch((e: unknown) => e)) as ProblemaException;
  expect(erro).toBeInstanceOf(ProblemaException);
  return [erro.getStatus(), erro.codigo];
}

describe('ProdutosAdminService', () => {
  it('lista com filtros e paginação no banco, no formato do contrato, sem auditar', async () => {
    const { service, chamadas, auditorias } = fixture();
    const saida = await service.listar({ busca: 'fone', categoriaId: SUB, ativo: false, abaixoEstoqueMinimo: true, page: 3, size: 20 });
    expect(saida).toMatchObject({ page: 3, size: 20, total: 41 });
    expect(saida.itens[0]).toMatchObject({
      categoriaId: OUTRA,
      subcategoriaId: SUB,
      precoCentavos: 19900,
      estoque: 3,
      abaixoEstoqueMinimo: true,
      notaMedia: 4.5,
      promocaoVigente: null,
      criadoEm: '2026-01-01T00:00:00.000Z',
      atualizadoEm: '2026-01-02T00:00:00.000Z',
    });
    expect(chamadas('LIMIT')[0]![1]).toEqual(['fone', SUB, false, true, 20, 40]);
    expect(auditorias()).toEqual([]);
  });

  it('detalha com a Promoção vigente; Produto inexistente ou id malformado é 404', async () => {
    const promo = { ...produto, promocaoId: OUTRA, precoPromocionalCentavos: '15000', inicioEm: '2026-01-01T00:00:00Z', fimEm: '2027-01-01T00:00:00Z' };
    const { service } = fixture({ 'AS "subcategoriaNome"': [promo] });
    expect((await service.detalhar(ID)).promocaoVigente).toEqual({
      id: OUTRA,
      precoPromocionalCentavos: 15000,
      inicioEm: '2026-01-01T00:00:00.000Z',
      fimEm: '2027-01-01T00:00:00.000Z',
    });
    expect(await codigoDe(fixture({ 'AS "subcategoriaNome"': [] }).service.detalhar(ID))).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);
    const ruim = fixture();
    expect(await codigoDe(ruim.service.detalhar('abc'))).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);
    expect(ruim.query).not.toHaveBeenCalled();
  });

  it('cria desativado, com Estoque 0 e Estoque Mínimo 5, grava Especificações e audita CRIACAO', async () => {
    const { service, chamadas, auditorias } = fixture();
    await service.criar({ ...entrada, especificacoes: [{ nome: 'Cor', valor: 'Preto' }] });
    const [sql, params] = chamadas('INSERT INTO produtos')[0]!;
    expect(sql).not.toMatch(/\bestoque\b|\bativo\b/); // vale o padrão do banco: 0 e false
    expect(params).toEqual([SUB, 'Fone X', 'Acme', 'Bom fone.', 19900, 300, 5, null, 'fone-x']);
    expect(chamadas('INSERT INTO especificacoes_produto')[0]![1]).toEqual([ID, 'Cor', 'Preto', 0]);
    expect(auditorias()).toEqual([
      {
        entidade: 'produtos',
        entidadeId: ID,
        acao: 'CRIACAO',
        antes: null,
        depois: expect.objectContaining({ ativo: false, estoque: 0, estoque_minimo: 5, especificacoes: [{ nome: 'Cor', valor: 'Preto', ordem: 0 }] }),
      },
    ]);
  });

  it('slug repetido ganha sufixo em vez de falhar', async () => {
    const { service, query, chamadas } = fixture();
    const base = query.getMockImplementation()!;
    let tentativas = 0;
    query.mockImplementation(async (sql, p) => (sql.includes('INSERT INTO produtos') && !tentativas++ ? [] : base(sql, p)));
    await service.criar(entrada);
    const slugs = chamadas('INSERT INTO produtos').map(([, p]) => p!.at(-1));
    expect(slugs).toEqual(['fone-x', expect.stringMatching(/^fone-x-[0-9a-f]{8}$/)]);
  });

  it.each([
    [[], 404, 'RECURSO_NAO_ENCONTRADO'],
    [[{ nivel: 1 }], 422, 'HIERARQUIA_CATEGORIA_INVALIDA'],
  ])('criar e editar exigem Subcategoria de nível 2 (%#)', async (categoria, status, codigo) => {
    const criar = fixture({ 'FROM categorias WHERE': categoria });
    expect(await codigoDe(criar.service.criar(entrada))).toEqual([status, codigo]);
    const editar = fixture({ 'FROM categorias WHERE': categoria });
    expect(await codigoDe(editar.service.atualizar(ID, { categoriaId: OUTRA }))).toEqual([status, codigo]);
    expect([...criar.chamadas('INSERT INTO'), ...editar.chamadas('UPDATE produtos')]).toEqual([]);
  });

  it('edita só o informado, nunca o Estoque nem Pedidos, e audita o diff', async () => {
    const { service, chamadas, auditorias } = fixture();
    await service.atualizar(ID, { precoCentavos: 25000 });
    const [sql, params] = chamadas('UPDATE produtos')[0]!;
    expect(sql).not.toMatch(/\bestoque =/);
    expect(params).toEqual([ID, SUB, 'Fone X', 'Acme', 'Bom fone.', 25000, 300, 5, null]);
    expect(chamadas('pedido')).toEqual([]);
    expect(chamadas('especificacoes_produto WHERE produto_id = $1').filter(([s]) => s.startsWith('DELETE'))).toEqual([]);
    expect(auditorias()).toEqual([
      { entidade: 'produtos', entidadeId: ID, acao: 'ALTERACAO', antes: { preco_centavos: 19900 }, depois: { preco_centavos: 25000 } },
    ]);
  });

  it('substitui o conjunto de Especificações e o leva ao diff; lista vazia apaga todas', async () => {
    const { service, chamadas, auditorias } = fixture();
    await service.atualizar(ID, { especificacoes: [] });
    expect(chamadas('DELETE FROM especificacoes_produto')).toHaveLength(1);
    expect(chamadas('INSERT INTO especificacoes_produto')).toEqual([]);
    expect(auditorias()[0]).toMatchObject({
      antes: { especificacoes: [{ nome: 'Cor', valor: 'Preto', ordem: 0 }] },
      depois: { especificacoes: [] },
    });
  });

  it('reenviar os mesmos valores não executa UPDATE nem audita', async () => {
    const { service, auditorias, chamadas } = fixture();
    await service.atualizar(ID, { precoCentavos: 19900, especificacoes: [{ valor: 'Preto', nome: 'Cor' }] });
    expect(chamadas('UPDATE produtos')).toEqual([]);
    expect(chamadas('DELETE FROM especificacoes_produto')).toEqual([]);
    expect(auditorias()).toEqual([]);
  });

  it.each([
    ['promoção vigente bloqueia', [{ id: OUTRA }], 14000, true],
    ['promoção futura bloqueia', [{ id: OUTRA }], 14000, true],
    ['promoção encerrada permite', [], 14000, false],
    ['preço acima do promocional permite', [], 16000, false],
  ])('redução de preço: %s', async (_caso, promocoes, preco, bloqueia) => {
    const f = fixture({ 'SELECT 1 FROM promocoes': promocoes as unknown[] });
    const erro = await f.service.atualizar(ID, { precoCentavos: preco as number }).then(() => null, (e: unknown) => e);
    expect(f.chamadas('SELECT 1 FROM promocoes')[0]?.[0]).toContain('fim_em > now()');
    if (bloqueia) {
      expect(erro).toBeInstanceOf(ProblemaException);
      const problema = erro as ProblemaException;
      expect([problema.getStatus(), problema.codigo, problema.erros]).toEqual([422, 'PRECO_PROMOCIONAL_INVALIDO', [{
        campo: 'precoCentavos', ponteiro: '/precoCentavos',
        mensagem: 'O novo preço não pode ser menor ou igual ao preço de uma Promoção vigente ou agendada. Encerre ou exclua a Promoção antes.',
      }]]);
      expect(f.chamadas('UPDATE produtos')).toEqual([]);
    } else expect(f.chamadas('UPDATE produtos')).toHaveLength(1);
  });

  it('ativa com imagem: trava o Produto antes de contar, e audita ATIVACAO', async () => {
    const { service, query, chamadas, auditorias } = fixture();
    await service.ativar(ID);
    const sqls = query.mock.calls.map(([s]) => s);
    expect(sqls.findIndex((s) => s.includes('FOR UPDATE'))).toBeLessThan(sqls.findIndex((s) => s.includes('FROM imagens_produto WHERE')));
    expect(chamadas('UPDATE produtos')[0]![1]).toEqual([ID, true]);
    expect(auditorias()).toEqual([
      { entidade: 'produtos', entidadeId: ID, acao: 'ATIVACAO', antes: { ativo: false }, depois: { ativo: true } },
    ]);
  });

  it('não ativa Produto sem imagem', async () => {
    const { service, chamadas, auditorias } = fixture({ 'count(*)::int AS total FROM imagens_produto': [{ total: 0 }] });
    expect(await codigoDe(service.ativar(ID))).toEqual([409, 'PRODUTO_SEM_IMAGEM']);
    expect(chamadas('UPDATE produtos')).toEqual([]);
    expect(auditorias()).toEqual([]);
  });

  it('desativa sem DELETE e audita DESATIVACAO', async () => {
    const { service, chamadas, auditorias } = fixture({ 'FOR UPDATE': [{ ...colunas, ativo: true }] });
    await service.desativar(ID);
    expect(chamadas('DELETE')).toEqual([]);
    expect(chamadas('UPDATE produtos')[0]![1]).toEqual([ID, false]);
    expect(auditorias()[0]).toMatchObject({ acao: 'DESATIVACAO', antes: { ativo: true }, depois: { ativo: false } });
  });

  it('repetir ativação ou desativação não grava nada', async () => {
    const ativo = fixture({ 'FOR UPDATE': [{ ...colunas, ativo: true }] });
    await ativo.service.ativar(ID);
    const inativo = fixture();
    await inativo.service.desativar(ID);
    for (const f of [ativo, inativo]) {
      expect(f.chamadas('UPDATE produtos')).toEqual([]);
      expect(f.auditorias()).toEqual([]);
    }
  });

  it('mutação em Produto inexistente é 404', async () => {
    const { service } = fixture({ 'FOR UPDATE': [] });
    for (const p of [service.atualizar(ID, { nome: 'Novo' }), service.ativar(ID), service.desativar(ID), service.ativar('abc')]) {
      expect(await codigoDe(p)).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);
    }
  });
});
