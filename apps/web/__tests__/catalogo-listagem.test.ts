import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/api', () => ({ requisitarApi: vi.fn() }));
import { requisitarApi } from '@/lib/api';
import {
  buscarProdutos,
  normalizarNome,
  obterCategorias,
  resultadoSchema,
  validarFiltros,
} from '@/lib/catalogo-listagem';
describe('Catálogo público', () => {
  it('normaliza acentos, espaços e caixa para correspondência de Categoria', () =>
    expect(normalizarNome('  Áudio   e VÍDEO ')).toBe('audio e video'));
  it('valida filtros conforme o contrato e recusa intervalos e parâmetros inválidos', () => {
    expect(
      validarFiltros({
        busca: ' fone ',
        precoMinCentavos: '100',
        precoMaxCentavos: '500',
        emEstoque: 'true',
        page: '2',
        size: '50',
        ordenacao: 'MENOR_PRECO',
      }),
    ).toMatchObject({
      success: true,
      data: { busca: 'fone', precoMinCentavos: 100, emEstoque: true, page: 2 },
    });
    for (const params of [
      { page: '0' },
      { size: '51' },
      { emEstoque: '1' },
      { precoMinCentavos: '501', precoMaxCentavos: '500' },
      { ordenacao: 'menor_preco' },
      { marca: ['a', 'b'] },
    ])
      expect(validarFiltros(params).success).toBe(false);
  });
  it('rejeita DTO de Produto incompleto', () =>
    expect(
      resultadoSchema.safeParse({ itens: [{}], page: 1, size: 20, total: 1, sugestoes: [] })
        .success,
    ).toBe(false));
  it('usa caches públicos previstos e valida a resposta', async () => {
    vi.mocked(requisitarApi).mockResolvedValueOnce({
      dados: { itens: [] },
      status: 200,
      correlationId: 'x',
    } as never);
    await expect(obterCategorias()).resolves.toEqual([]);
    expect(requisitarApi).toHaveBeenLastCalledWith(
      expect.objectContaining({
        caminho: '/categorias',
        next: { revalidate: 300, tags: ['categorias'] },
      }),
    );
    vi.mocked(requisitarApi).mockResolvedValueOnce({
      dados: { itens: [], page: 1, size: 20, total: 0, sugestoes: ['fone'] },
      status: 200,
      correlationId: 'x',
    } as never);
    await expect(buscarProdutos({ busca: 'fone' }, 30)).resolves.toMatchObject({
      sugestoes: ['fone'],
    });
    expect(requisitarApi).toHaveBeenLastCalledWith(
      expect.objectContaining({
        caminho: '/produtos',
        consulta: { busca: 'fone' },
        next: { revalidate: 30, tags: ['catalogo'] },
      }),
    );
  });
});
