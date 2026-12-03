import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { resetarComparador } from '@/lib/comparador-store';
import ProdutoNaoEncontrado from '@/app/(loja)/produtos/[slug]/not-found';
import PaginaProduto, { generateMetadata } from '@/app/(loja)/produtos/[slug]/page';
import { GaleriaProduto, type ImagemGaleriaItem } from '@/components/GaleriaProduto';
import { TabelaParcelas } from '@/components/TabelaParcelas';

const { requisitarApiMock, notFoundMock } = vi.hoisted(() => ({
  requisitarApiMock: vi.fn(), notFoundMock: vi.fn(() => { throw new Error('NEXT_NOT_FOUND'); }),
}));
vi.mock('@/lib/api', () => ({ requisitarApi: requisitarApiMock }));
vi.mock('next/navigation', () => ({ notFound: notFoundMock, redirect: vi.fn() }));

const criarImagens = (n: number): ImagemGaleriaItem[] => Array.from({ length: n }, (_, i) => ({ id: `img-${i + 1}`, url: `/imagens/00000000-0000-4000-8000-00000000000${i}.webp`, ordem: i + 1, principal: i === 0, larguraPx: 800, alturaPx: 800 }));
const PRODUTO = {
  id: 'prod-1', nome: 'Notebook ProBook X16', slug: 'notebook-probook-x16', marca: 'ApexTech', descricao: 'Notebook para desenvolvimento.',
  categoriaId: 'cat-1', categoriaNome: 'Informática', categoriaSlug: 'informatica', subcategoriaId: 'sub-1', subcategoriaNome: 'Notebooks', subcategoriaSlug: 'notebooks', precoOriginalCentavos: 549900, precoAtualCentavos: 469900,
  promocaoVigente: { id: 'p1', precoPromocionalCentavos: 469900, inicioEm: '2026-11-20T03:00:00Z', fimEm: '2026-11-30T23:59:00Z' }, opcoesParcelamento: [],
  pesoGramas: 1680, emEstoque: true, estoqueDisponivel: 14, maxUnidadesPorPedido: 5, garantiaLegalDias: 90 as const, garantiaContratualMeses: 12,
  notaMedia: 4.8, totalAvaliacoes: 128, imagens: criarImagens(3), especificacoes: [],
};

describe('PDP núcleo comercial, galeria com zoom e estados de estoque', () => {
  beforeEach(() => { requisitarApiMock.mockReset(); notFoundMock.mockClear(); resetarComparador(); });

  it('limita galeria a 8 WebP via /imagens/, navega por teclado e amplia no zoom acessível', async () => {
    const u = userEvent.setup();
    const { rerender } = render(<GaleriaProduto produtoNome="Notebook ProBook X16" imagens={criarImagens(10)} />);
    expect(screen.getAllByRole('button', { name: /Selecionar imagem/i })).toHaveLength(8);
    expect(screen.getByRole('img', { name: /imagem 1 de 8/i })).toHaveAttribute('src', expect.stringContaining('/imagens/'));
    screen.getByRole('button', { name: 'Selecionar imagem 1 de 8' }).focus();
    await u.keyboard('{ArrowRight}');
    expect(screen.getByRole('status')).toHaveTextContent('Imagem 2 de 8');
    await u.click(screen.getByRole('button', { name: /Ampliar imagem/i }));
    await u.click(screen.getByRole('button', { name: /Zoom \+/i }));
    expect(screen.getByRole('dialog')).toHaveTextContent('150%');
    await u.click(screen.getByRole('button', { name: /Fechar/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(<GaleriaProduto produtoNome="Sem Foto" imagens={[]} />);
    expect(screen.getByText('Imagem indisponível')).toBeInTheDocument();
  });

  it('exibe tabela de parcelas até 12x apenas para valor >= R$ 50,00', () => {
    const { rerender } = render(<TabelaParcelas precoAtualCentavos={4990} />);
    expect(screen.queryByText(/tabela de parcelas/i)).not.toBeInTheDocument();
    rerender(<TabelaParcelas precoAtualCentavos={469900} />);
    expect(screen.getAllByText(/12x de R\$\s*391,58/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('listitem')).toHaveLength(12);
  });

  it('renderiza PDP promocional, garantias, Esgotado, Produto indisponível e aciona notFound em 404', async () => {
    requisitarApiMock.mockResolvedValueOnce({ dados: PRODUTO, status: 200, correlationId: 'c1' });
    expect((await generateMetadata({ params: Promise.resolve({ slug: PRODUTO.slug }) })).title).toBe('Notebook ProBook X16');
    requisitarApiMock.mockResolvedValueOnce({ dados: PRODUTO, status: 200, correlationId: 'c2' });
    const { rerender } = render(await PaginaProduto({ params: Promise.resolve({ slug: PRODUTO.slug }) }));
    expect(requisitarApiMock).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'get', caminho: '/produtos/{slug}', parametrosCaminho: { slug: PRODUTO.slug }, next: { revalidate: 60, tags: ['catalogo', `produto:${PRODUTO.slug}`] } }));
    expect(screen.getByRole('link', { name: /^Inform/ })).toHaveAttribute('href', '/categorias/informatica');
    expect(screen.getByRole('link', { name: 'Notebooks' })).toHaveAttribute('href', '/categorias/notebooks');
    expect(screen.getByText(/R\$\s*5\.499,00/)).toHaveClass('line-through');
    expect(screen.getByText(/^R\$\s*4\.699,00$/)).toBeInTheDocument();
    expect(screen.getByText(/90 dias/)).toBeInTheDocument();
    expect(screen.getByText(/12 meses/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Adicionar ao Carrinho/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Comparar' })).toHaveAttribute('aria-pressed', 'false');
    requisitarApiMock.mockResolvedValueOnce({ dados: { ...PRODUTO, emEstoque: false, estoqueDisponivel: 0 }, status: 200, correlationId: 'c3' });
    rerender(await PaginaProduto({ params: Promise.resolve({ slug: PRODUTO.slug }) }));
    expect(screen.getByRole('button', { name: 'Esgotado' })).toBeDisabled();
    requisitarApiMock.mockRejectedValueOnce(new ApiError({ status: 404, codigo: 'PRODUTO_INDISPONIVEL', title: 'Produto indisponível', detail: 'Desativado', correlationId: 'c4' }));
    await expect(PaginaProduto({ params: Promise.resolve({ slug: 'inexistente' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    rerender(<ProdutoNaoEncontrado />);
    expect(screen.getByRole('heading', { name: 'Produto indisponível' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar ao Carrinho' })).toBeDisabled();
  });
});
