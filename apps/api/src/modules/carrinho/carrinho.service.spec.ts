import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import { CarrinhoService } from './carrinho.service.js';

const config = {
  max_unidades_por_produto: 5,
  frete_gratis_acima_de_centavos: '10000',
};
const ativo = {
  produto_id: 'a',
  nome: 'Ativo',
  slug: 'ativo',
  arquivo: null,
  quantidade: 2,
  preco_referencia_centavos: '1000',
  preco_centavos: '1200',
  preco_promocional_centavos: null,
  ativo: true,
  estoque: 1,
  peso_gramas: 500,
};
const inativo = {
  ...ativo,
  produto_id: 'b',
  nome: 'Inativo',
  ativo: false,
  estoque: 5,
};
function setup(query: (sql: string, params?: unknown[]) => unknown) {
  const manager = {
    query: jest.fn(async (sql: string, params?: unknown[]) => query(sql, params)),
  };
  const banco = {
    transaction: async (fn: (m: typeof manager) => unknown) => fn(manager),
  };
  return {
    service: new CarrinhoService(banco as unknown as DataSource),
    manager,
  };
}
describe('CarrinhoService', () => {
  it('recalcula preço e exclui produto desativado do subtotal, com avisos', async () => {
    const { service } = setup((sql) => {
      if (sql.startsWith('SELECT id FROM carrinhos')) return [{ id: 'cart' }];
      if (sql.includes('FROM itens_carrinho i JOIN produtos')) return [ativo, inativo];
      if (sql.includes('FROM configuracoes_loja')) return [config];
      return [];
    });
    const saida = await service.obter('cliente');
    expect(saida.subtotalCentavos).toBe(2400);
    expect(saida.itens[1]!.subtotalCentavos).toBe(0);
    expect(saida.avisos.map((a) => a.tipo)).toEqual(
      expect.arrayContaining(['PRECO_ALTERADO', 'PRODUTO_DESATIVADO', 'ESTOQUE_INSUFICIENTE']),
    );
  });
  it('persiste somente o hash do token de um novo visitante', async () => {
    let armazenado: unknown;
    const { service } = setup((sql, params) => {
      if (sql.startsWith('INSERT INTO carrinhos')) {
        armazenado = params?.[0];
        return [{ id: 'cart' }];
      }
      if (sql.includes('FOR SHARE OF p'))
        return [{ id: 'produto', ativo: true, estoque: 5, preco: '1200' }];
      if (sql.includes('FROM configuracoes_loja')) return [config];
      return [];
    });
    const saida = await service.adicionar(undefined, undefined, {
      produtoId: 'produto',
      quantidade: 1,
    });
    expect(saida.tokenVisitante).toHaveLength(43);
    expect(Buffer.isBuffer(armazenado)).toBe(true);
    expect((armazenado as Buffer).length).toBe(32);
  });
  it('explica cupom fora de validade', async () => {
    const { service } = setup((sql) => {
      if (sql.includes('FROM configuracoes_loja')) return [config];
      if (sql.includes('FROM cupons')) return [{ ativo: true, em_vigencia: false, disponivel: true }];
      return [];
    });
    await expect(service.obter(undefined, undefined, { cupomCodigo: 'VENCIDO' })).rejects.toMatchObject({
      codigo: 'CUPOM_INVALIDO',
      detail: 'Cupom fora da validade.',
    });
  });
});
