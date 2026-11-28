import { describe, expect, it, jest } from '@jest/globals';
import { DataSource } from 'typeorm';
import { CategoriasService } from './categorias.service.js';

describe('CategoriasService', () => {
  it('retorna a árvore ordenada, mantém categorias vazias e consulta uma única vez', async () => {
    const query = jest.fn<DataSource['query']>().mockResolvedValue([
      {
        categoria_id: 'cat-a',
        categoria_nome: 'Áudio',
        categoria_slug: 'audio',
        categoria_ordem: 1,
        subcategoria_id: 'sub-a',
        subcategoria_nome: 'Fones',
        subcategoria_slug: 'fones',
        subcategoria_ordem: 1,
      },
      {
        categoria_id: 'cat-a',
        categoria_nome: 'Áudio',
        categoria_slug: 'audio',
        categoria_ordem: 1,
        subcategoria_id: 'sub-b',
        subcategoria_nome: 'Caixas',
        subcategoria_slug: 'caixas',
        subcategoria_ordem: 2,
      },
      {
        categoria_id: 'cat-b',
        categoria_nome: 'Computadores',
        categoria_slug: 'computadores',
        categoria_ordem: 2,
        subcategoria_id: null,
        subcategoria_nome: null,
        subcategoria_slug: null,
        subcategoria_ordem: null,
      },
    ]);
    const service = new CategoriasService({ query } as unknown as DataSource);

    await expect(service.listar()).resolves.toEqual({
      itens: [
        {
          id: 'cat-a',
          nome: 'Áudio',
          slug: 'audio',
          ordem: 1,
          subcategorias: [
            { id: 'sub-a', nome: 'Fones', slug: 'fones', ordem: 1 },
            { id: 'sub-b', nome: 'Caixas', slug: 'caixas', ordem: 2 },
          ],
        },
        {
          id: 'cat-b',
          nome: 'Computadores',
          slug: 'computadores',
          ordem: 2,
          subcategorias: [],
        },
      ],
    });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain('LEFT JOIN categorias AS subcategoria');
    expect(query.mock.calls[0]?.[0]).not.toContain('produtos');
  });

  it('retorna lista vazia quando não há categorias', async () => {
    const query = jest.fn<DataSource['query']>().mockResolvedValue([]);
    const service = new CategoriasService({ query } as unknown as DataSource);

    await expect(service.listar()).resolves.toEqual({ itens: [] });
  });
});
