import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  searchParams: new URLSearchParams(),
  requisitarApi: vi.fn(),
  notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND'); }),
  redirect: vi.fn((destino: string) => { throw new Error(`REDIRECT:${destino}`); }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }), useSearchParams: () => mocks.searchParams, notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitarApi }));

import PaginaCategoria, { generateMetadata } from '@/app/(loja)/categorias/[slug]/page';

const CATS = [{ id: 'cat-1', nome: 'Informática', slug: 'informatica', ordem: 1, subcategorias: [{ id: 'sub-1', nome: 'Notebooks', slug: 'notebooks', ordem: 1 }] }];
const PROD = { id: 'prod-1', nome: 'Notebook Pro 16', slug: 'notebook-pro-16', marca: 'VoltCore', categoriaId: 'cat-1', categoriaNome: 'Informática', subcategoriaId: 'sub-1', subcategoriaNome: 'Notebooks', precoOriginalCentavos: 520000, precoAtualCentavos: 469900, emPromocao: true, emEstoque: true, notaMedia: 4.8, totalAvaliacoes: 42, imagemPrincipalUrl: '/imagens/p1.webp', maxParcelasSemJuros: 12 };

describe('Página /categorias/[slug] com filtros facetados, paginação e 404', () => {
  beforeEach(() => { mocks.push.mockReset(); mocks.requisitarApi.mockReset(); mocks.notFound.mockClear(); mocks.redirect.mockClear(); mocks.searchParams = new URLSearchParams(); });

  it('gera metadados, breadcrumbs, filtros preservando [slug] e paginação explícita', async () => {
    mocks.searchParams = new URLSearchParams('marca=VoltCore&precoMin=1000&precoMax=6000&notaMin=4.5&emEstoque=1&ordenacao=MENOR_PRECO&page=2');
    mocks.requisitarApi.mockImplementation(async (op: { caminho: string }) => op.caminho === '/categorias'
      ? { dados: { itens: CATS }, status: 200, correlationId: 'c1' }
      : { dados: { itens: [PROD], page: 2, size: 12, total: 25, sugestoes: [] }, status: 200, correlationId: 'c2' });
    expect((await generateMetadata({ params: Promise.resolve({ slug: 'informatica' }) })).title).toBe('Informática');
    render(await PaginaCategoria({ params: Promise.resolve({ slug: 'informatica' }), searchParams: Promise.resolve({ marca: 'VoltCore', precoMin: '1000', precoMax: '6000', notaMin: '4.5', emEstoque: '1', ordenacao: 'MENOR_PRECO', page: '2' }) }));
    expect(mocks.requisitarApi).toHaveBeenCalledWith(expect.objectContaining({ caminho: '/produtos', consulta: { categoriaId: 'cat-1', marca: 'VoltCore', precoMinCentavos: 100000, precoMaxCentavos: 600000, notaMinima: 4.5, emEstoque: true, ordenacao: 'MENOR_PRECO', page: 2, size: 12 }, next: { revalidate: 60, tags: ['catalogo'] } }));
    const trilha = screen.getByRole('navigation', { name: 'Trilha de navegação' });
    expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/');
    expect(within(trilha).getByText('Informática')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 1, name: 'Informática' })).toBeInTheDocument();
    expect(screen.getByText('Exibindo 1 de 25 produtos encontrados')).toHaveAttribute('aria-live', 'polite');
    const regiaoChips = screen.getByRole('region', { name: 'Filtros aplicados' });
    expect(within(regiaoChips).queryByRole('link', { name: /Remover filtro Categoria/i })).not.toBeInTheDocument();
    expect(within(regiaoChips).getByRole('link', { name: 'Remover filtro Marca: VoltCore' })).toHaveAttribute('href', expect.stringMatching(/^\/categorias\/informatica\?(?!.*marca=).*precoMin=1000/));
    expect(within(regiaoChips).getByRole('link', { name: 'Limpar todos' })).toHaveAttribute('href', '/categorias/informatica');
    expect(screen.getByRole('link', { name: 'Notebooks' })).toHaveAttribute('href', '/categorias/notebooks');
    expect(screen.getByRole('link', { name: 'Notebook Pro 16' })).toHaveAttribute('href', '/produtos/notebook-pro-16');
    expect(screen.queryByLabelText('Categoria')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/especifica/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Anterior' })).toHaveAttribute('href', expect.stringMatching(/^\/categorias\/informatica\?.*page=1/));
    expect(screen.getByRole('link', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', expect.stringMatching(/^\/categorias\/informatica\?.*page=3/));
  });

  it('resolve subcategoria com breadcrumb hierárquico, atualiza filtros preservando [slug] e exibe estado vazio', async () => {
    const u = userEvent.setup();
    mocks.searchParams = new URLSearchParams('marca=Inexistente&page=2');
    mocks.requisitarApi.mockImplementation(async (op: { caminho: string }) => op.caminho === '/categorias'
      ? { dados: { itens: CATS }, status: 200, correlationId: 'c3' }
      : { dados: { itens: [], page: 2, size: 12, total: 0, sugestoes: [] }, status: 200, correlationId: 'c4' });
    expect((await generateMetadata({ params: Promise.resolve({ slug: 'notebooks' }) })).title).toBe('Notebooks — Informática');
    render(await PaginaCategoria({ params: Promise.resolve({ slug: 'notebooks' }), searchParams: Promise.resolve({ marca: 'Inexistente', page: '2' }) }));
    const trilha = screen.getByRole('navigation', { name: 'Trilha de navegação' });
    expect(within(trilha).getByRole('link', { name: 'Informática' })).toHaveAttribute('href', '/categorias/informatica');
    expect(within(trilha).getByText('Notebooks')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum produto encontrado em Notebooks');
    expect(within(screen.getByRole('status')).getByRole('link', { name: 'Remover filtro Marca: Inexistente' })).toHaveAttribute('href', '/categorias/notebooks');
    expect(screen.getByRole('link', { name: 'Limpar filtros da categoria' })).toHaveAttribute('href', '/categorias/notebooks');
    await u.selectOptions(screen.getByLabelText('Ordenar por'), 'MAIOR_PRECO');
    expect(mocks.push).toHaveBeenLastCalledWith('/categorias/notebooks?marca=Inexistente&page=1&ordenacao=MAIOR_PRECO');
    await u.click(screen.getByLabelText('Somente em Estoque'));
    expect(mocks.push).toHaveBeenLastCalledWith('/categorias/notebooks?marca=Inexistente&page=1&emEstoque=1');
    await u.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(mocks.push).toHaveBeenLastCalledWith('/categorias/notebooks?page=1');
  });

  it('redireciona para a última página válida quando page excede o total na categoria (UC-CAT-01 5a)', async () => {
    mocks.requisitarApi.mockImplementation(async (op: { caminho: string }) => op.caminho === '/categorias'
      ? { dados: { itens: CATS }, status: 200, correlationId: 'c9' }
      : { dados: { itens: [], page: 5, size: 12, total: 25, sugestoes: [] }, status: 200, correlationId: 'c10' });

    await expect(
      PaginaCategoria({ params: Promise.resolve({ slug: 'informatica' }), searchParams: Promise.resolve({ marca: 'VoltCore', page: '5' }) }),
    ).rejects.toThrow('REDIRECT:/categorias/informatica?marca=VoltCore&page=3');
    expect(mocks.redirect).toHaveBeenCalledWith('/categorias/informatica?marca=VoltCore&page=3');
  });

  it('aciona notFound() para slug inexistente, formato inválido ou 404 da API e relança 500', async () => {
    mocks.requisitarApi.mockResolvedValueOnce({ dados: { itens: CATS }, status: 200, correlationId: 'c5' });
    expect((await generateMetadata({ params: Promise.resolve({ slug: 'inexistente' }) })).title).toBe('Categoria não encontrada');
    expect((await generateMetadata({ params: Promise.resolve({ slug: '../invalido' }) })).title).toBe('Categoria não encontrada');
    mocks.requisitarApi.mockResolvedValueOnce({ dados: { itens: CATS }, status: 200, correlationId: 'c6' });
    await expect(PaginaCategoria({ params: Promise.resolve({ slug: 'inexistente' }), searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.requisitarApi).not.toHaveBeenCalledWith(expect.objectContaining({ caminho: '/produtos' }));
    await expect(PaginaCategoria({ params: Promise.resolve({ slug: '../invalido' }), searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND');
    mocks.requisitarApi.mockRejectedValueOnce(new ApiError({ status: 404, codigo: 'CATEGORIA_NAO_ENCONTRADA', title: 'Não encontrada', detail: 'Ausente', correlationId: 'c7' }));
    await expect(PaginaCategoria({ params: Promise.resolve({ slug: 'informatica' }), searchParams: Promise.resolve({}) })).rejects.toThrow('NEXT_NOT_FOUND');
    const erro500 = new ApiError({ status: 500, codigo: 'ERRO_INTERNO', title: 'Falha', detail: 'Erro', correlationId: 'c8' });
    mocks.requisitarApi.mockRejectedValueOnce(erro500);
    await expect(PaginaCategoria({ params: Promise.resolve({ slug: 'informatica' }), searchParams: Promise.resolve({}) })).rejects.toBe(erro500);
  });
});
