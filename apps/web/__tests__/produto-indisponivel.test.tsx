import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ProdutoPage from '@/app/(loja)/produtos/[slug]/page';
import { ApiError } from '@/lib/api-error';
import { buscarProdutos } from '@/lib/catalogo-listagem';
import { obterProduto } from '@/lib/catalogo-detalhe';

vi.mock('@/lib/catalogo-detalhe', () => ({
  obterProduto: vi.fn(),
  obterAvaliacoes: vi.fn(),
  moeda: vi.fn(),
}));
vi.mock('@/lib/catalogo-listagem', () => ({ buscarProdutos: vi.fn() }));
vi.mock('@/components/CardProdutoVitrine', () => ({
  CardProdutoVitrine: ({ produto }: { produto: { nome: string } }) => <div>{produto.nome}</div>,
}));

describe('produto indisponível', () => {
  it('apresenta sugestões da listagem pública', async () => {
    vi.mocked(obterProduto).mockRejectedValueOnce(
      new ApiError({
        status: 404,
        codigo: 'NAO_ENCONTRADO',
        title: 'Não encontrado',
        detail: '',
        correlationId: 'teste',
      }),
    );
    vi.mocked(buscarProdutos).mockResolvedValueOnce({
      itens: [{ id: 'ativo', nome: 'Produto ativo' }],
      page: 1,
      size: 4,
      total: 1,
      sugestoes: [],
    } as never);
    render(
      await ProdutoPage({
        params: Promise.resolve({ slug: 'produto-ausente' }),
        searchParams: Promise.resolve({}),
      }),
    );
    expect(screen.getByRole('heading', { name: 'Produto indisponível' })).toBeInTheDocument();
    expect(await screen.findByText('Produto ativo')).toBeInTheDocument();
    expect(buscarProdutos).toHaveBeenCalledWith({ page: 1, size: 4, ordenacao: 'NOVIDADES' });
  });
});
