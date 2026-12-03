import { describe, expect, it, jest } from '@jest/globals';
import { ProdutosAdminController } from './produtos-admin.controller.js';
import type { ProdutosAdminService } from './produtos-admin.service.js';

const SUB = '019a0e10-0000-7000-8000-000000000002';
const corpo = { nome: 'Fone X', marca: 'Acme', descricao: 'Bom.', precoCentavos: 1, categoriaId: SUB, pesoGramas: 1 };

function fixture() {
  const service = { listar: jest.fn(), criar: jest.fn(), atualizar: jest.fn() };
  return { controller: new ProdutosAdminController(service as unknown as ProdutosAdminService), service };
}

const recusa = (chamar: () => unknown) => expect(chamar).toThrow(expect.objectContaining({ codigo: 'VALIDACAO_ENTRADA' }));

describe('ProdutosAdminController', () => {
  it.each([
    { estoque: 10 },
    { ativo: true },
    { notaMedia: 5 },
    { nome: '  a ' },
    { marca: '   ' },
    { precoCentavos: 0 },
    { pesoGramas: 0 },
    { pesoGramas: 2147483648 },
    { estoqueMinimo: -1 },
    { garantiaContratualMeses: 121 },
    { especificacoes: [{ nome: 'Cor', valor: ' ' }] },
    { especificacoes: [{ nome: 'Cor', valor: 'a', ordem: 32768 }] },
    { especificacoes: [{ nome: 'Cor', valor: 'a' }, { nome: ' cor', valor: 'b' }] },
  ])('criar e editar recusam %j com 400', (extra) => {
    const { controller, service } = fixture();
    recusa(() => controller.criar({ ...corpo, ...extra }));
    recusa(() => controller.atualizar(SUB, extra));
    expect(service.criar).not.toHaveBeenCalled();
    expect(service.atualizar).not.toHaveBeenCalled();
  });

  it('criar exige os campos obrigatórios e editar exige ao menos um', () => {
    const { controller } = fixture();
    const { categoriaId: _sem, ...incompleto } = corpo;
    recusa(() => controller.criar(incompleto));
    recusa(() => controller.atualizar(SUB, {}));
  });

  it('converte a query da lista e aplica a paginação padrão', () => {
    const { controller, service } = fixture();
    controller.listar({ ativo: 'false', abaixoEstoqueMinimo: 'true', categoriaId: SUB });
    expect(service.listar).toHaveBeenCalledWith({ ativo: false, abaixoEstoqueMinimo: true, categoriaId: SUB, page: 1, size: 20 });
    recusa(() => controller.listar({ size: '51' }));
    recusa(() => controller.listar({ marca: 'x' }));
  });
});
