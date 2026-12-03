import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import { ProdutosService } from './produtos.service.js';

describe('ProdutosService.detalhar', () => {
  it('retorna slugs da Categoria e da Subcategoria', async () => {
    const row = {
      id: 'p1', nome: 'Fone', slug: 'fone', marca: 'Acme', descricao: 'Bom', ativo: true,
      categoria_id: 'c1', categoria_nome: 'Áudio', categoria_slug: 'audio',
      subcategoria_id: 'c2', subcategoria_nome: 'Fones', subcategoria_slug: 'fones',
      preco_original: '10000', preco_atual: '10000', promocao_id: null, inicio_em: null, fim_em: null,
      peso_gramas: 100, estoque: 2, garantia_contratual_meses: null, nota_media: null, total_avaliacoes: 0,
      parcela_minima: '1000', max_unidades: 5, imagens: [], especificacoes: [],
    };
    const query = jest.fn(async (_sql: string) => [row]);
    const db = { query } as unknown as DataSource;
    const saida = await new ProdutosService(db).detalhar('fone');
    expect(saida).toMatchObject({ categoriaSlug: 'audio', subcategoriaSlug: 'fones' });
    expect(query.mock.calls[0]?.[0]).toContain('c.slug AS categoria_slug');
    expect(query.mock.calls[0]?.[0]).toContain('s.slug AS subcategoria_slug');
  });
});
