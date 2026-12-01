import { describe, expect, it, jest } from '@jest/globals';
import { DataSource, QueryFailedError } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { ListaDesejosService } from './lista-desejos.service.js';

const cliente = '0194a1b2-c3d4-7e8f-9012-3456789abcde';
const produto = '0194a1b2-c3d4-7e8f-9012-000000000001';
const criado = new Date('2026-01-02T03:04:05.000Z');
const linha = {
  id: 'i1',
  produto_id: produto,
  nome: 'Fone',
  slug: 'fone',
  arquivo: 'a.webp',
  preco: '9900',
  ativo: true,
  estoque: 3,
  criado_em: criado,
};

function criar(...respostas: unknown[]) {
  const query = jest.fn<DataSource['query']>();
  for (const r of respostas) query.mockResolvedValueOnce(r as never);
  const manager = { query };
  const transaction = jest.fn((fn: (m: unknown) => unknown) => fn(manager));
  const service = new ListaDesejosService({ query, transaction } as unknown as DataSource);
  return { service, query };
}
const erroDe = async (p: Promise<unknown>) => (await p.catch((e: unknown) => e)) as ProblemaException;

describe('ListaDesejosService.listar', () => {
  it('lista só do Cliente da sessão, recente primeiro, com uma consulta de página e uma de total', async () => {
    const { service, query } = criar(
      [linha, { ...linha, id: 'i2', ativo: false, estoque: 0, arquivo: null }],
      [{ total: 7 }],
    );
    const saida = await service.listar(cliente, { page: 2, size: 5 });
    expect(query).toHaveBeenCalledTimes(2);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toMatch(/i\.cliente_id = \$1/);
    expect(sql).toMatch(/ORDER BY i\.criado_em DESC, i\.id DESC/);
    expect(params).toEqual([cliente, 5, 5]);
    expect(query.mock.calls[1]![1]).toEqual([cliente]);
    expect(saida).toMatchObject({ page: 2, size: 5, total: 7 });
    expect(saida.itens[0]).toEqual({
      id: 'i1',
      produtoId: produto,
      produtoNome: 'Fone',
      produtoSlug: 'fone',
      imagemPrincipalUrl: '/imagens/a.webp',
      precoAtualCentavos: 9900,
      produtoDesativado: false,
      emEstoque: true,
      adicionadoEm: '2026-01-02T03:04:05.000Z',
    });
    expect(saida.itens[1]).toMatchObject({ produtoDesativado: true, emEstoque: false, imagemPrincipalUrl: null });
  });

  it('Produto esgotado e ativo vem sem estoque e não desativado', async () => {
    const { service } = criar([{ ...linha, estoque: 0 }], [{ total: 1 }]);
    const { itens } = await service.listar(cliente, { page: 1, size: 20 });
    expect(itens[0]).toMatchObject({ produtoDesativado: false, emEstoque: false });
  });
});

describe('ListaDesejosService.adicionar', () => {
  it('trava a linha do Cliente com FOR UPDATE antes de contar e insere sem reservar Estoque', async () => {
    const { service, query } = criar([{ id: cliente }], [{ id: produto }], [{ total: 99, existe: false }], [{ id: 'i1' }], [linha]);
    const saida = await service.adicionar(cliente, produto);
    expect(query.mock.calls[0]![0]).toMatch(/FROM usuarios WHERE id = \$1 FOR UPDATE/);
    expect(query.mock.calls[2]![0]).toMatch(/count\(\*\)/);
    expect(query.mock.calls.map((c) => c[0]).join(' ')).not.toMatch(/UPDATE produtos/);
    expect(saida).toMatchObject({ id: 'i1', produtoId: produto });
  });

  it('recusa o 101º Produto com 409 LIMITE_LISTA_DESEJOS_ATINGIDO', async () => {
    const { service, query } = criar([{ id: cliente }], [{ id: produto }], [{ total: 100, existe: false }]);
    const e = await erroDe(service.adicionar(cliente, produto));
    expect(e).toMatchObject({ codigo: 'LIMITE_LISTA_DESEJOS_ATINGIDO', status: 409 });
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('recusa Produto já na lista com 409 ITEM_JA_NA_LISTA_DESEJOS, mesmo com a lista cheia', async () => {
    const { service } = criar([{ id: cliente }], [{ id: produto }], [{ total: 100, existe: true }]);
    expect(await erroDe(service.adicionar(cliente, produto))).toMatchObject({
      codigo: 'ITEM_JA_NA_LISTA_DESEJOS',
      status: 409,
    });
  });

  it('converte a corrida 23505 em uq_itens_lista_desejos em ITEM_JA_NA_LISTA_DESEJOS', async () => {
    const { service, query } = criar([{ id: cliente }], [{ id: produto }], [{ total: 1, existe: false }]);
    query.mockRejectedValueOnce(
      new QueryFailedError(
        'INSERT',
        [],
        Object.assign(new Error('dup'), { code: '23505', constraint: 'uq_itens_lista_desejos' }),
      ),
    );
    expect(await erroDe(service.adicionar(cliente, produto))).toMatchObject({
      codigo: 'ITEM_JA_NA_LISTA_DESEJOS',
      status: 409,
    });
  });

  it('propaga outros erros do banco', async () => {
    const { service, query } = criar([{ id: cliente }], [{ id: produto }], [{ total: 1, existe: false }]);
    query.mockRejectedValueOnce(new Error('boom'));
    await expect(service.adicionar(cliente, produto)).rejects.toThrow('boom');
  });

  it('Produto inexistente ou desativado devolve 404', async () => {
    const { service } = criar([{ id: cliente }], []);
    expect(await erroDe(service.adicionar(cliente, produto))).toMatchObject({
      codigo: 'RECURSO_NAO_ENCONTRADO',
      status: 404,
    });
  });
});

describe('ListaDesejosService.remover', () => {
  it('remove só da lista do Cliente da sessão', async () => {
    const { service, query } = criar([{ id: 'i1' }]);
    await service.remover(cliente, produto);
    expect(query.mock.calls[0]![0]).toMatch(
      /DELETE FROM itens_lista_desejos WHERE cliente_id = \$1 AND produto_id = \$2 RETURNING id\) SELECT/,
    );
    expect(query.mock.calls[0]![1]).toEqual([cliente, produto]);
  });

  it('item ausente ou de outro Cliente devolve 404', async () => {
    const { service } = criar([]);
    expect(await erroDe(service.remover(cliente, produto))).toMatchObject({
      codigo: 'RECURSO_NAO_ENCONTRADO',
      status: 404,
    });
  });
});
