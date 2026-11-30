import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ push: vi.fn(), searchParams: new URLSearchParams(), requisitarApi: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }), useSearchParams: () => mocks.searchParams }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitarApi }));

import PaginaBusca from '@/app/(loja)/busca/page';
import { FiltrosCatalogo } from '@/components/FiltrosCatalogo';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';

const CATS = [{ id: 'cat-1', nome: 'Informática', slug: 'informatica', ordem: 1, subcategorias: [{ id: 'sub-1', nome: 'Notebooks', slug: 'notebooks', ordem: 1 }] }];
const PROD = { id: 'prod-1', nome: 'Notebook Pro 16', slug: 'notebook-pro-16', marca: 'VoltCore', categoriaId: 'cat-1', categoriaNome: 'Informática', subcategoriaId: 'sub-1', subcategoriaNome: 'Notebooks', precoOriginalCentavos: 520000, precoAtualCentavos: 469900, emPromocao: true, emEstoque: true, notaMedia: 4.8, totalAvaliacoes: 42, imagemPrincipalUrl: '/imagens/p1.webp', maxParcelasSemJuros: 12 };

describe('Busca com filtros facetados, ordenação e paginação explícita', () => {
  beforeEach(() => { mocks.push.mockReset(); mocks.requisitarApi.mockReset(); mocks.searchParams = new URLSearchParams(); });

  it('sincroniza searchParams com a API e renderiza resultados e paginação explícita', async () => {
    mocks.searchParams = new URLSearchParams('q=notebook&categoria=notebooks&marca=VoltCore&precoMin=1000&precoMax=6000&notaMin=4.5&emEstoque=1&ordenacao=MENOR_PRECO&page=2');
    mocks.requisitarApi.mockImplementation(async (op: { caminho: string }) => op.caminho === '/categorias' ? { dados: { itens: CATS }, status: 200, correlationId: 'c1' } : { dados: { itens: [PROD], page: 2, size: 12, total: 25, sugestoes: [] }, status: 200, correlationId: 'c2' });
    render(await PaginaBusca({ searchParams: Promise.resolve({ q: 'notebook', categoria: 'notebooks', marca: 'VoltCore', precoMin: '1000', precoMax: '6000', notaMin: '4.5', emEstoque: '1', ordenacao: 'MENOR_PRECO', page: '2' }) }));
    expect(mocks.requisitarApi).toHaveBeenCalledWith(expect.objectContaining({ caminho: '/produtos', consulta: { busca: 'notebook', categoriaId: 'sub-1', marca: 'VoltCore', precoMinCentavos: 100000, precoMaxCentavos: 600000, notaMinima: 4.5, emEstoque: true, ordenacao: 'MENOR_PRECO', page: 2, size: 12 }, next: { revalidate: 30, tags: ['catalogo'] } }));
    expect(screen.getByRole('heading', { level: 1, name: 'Resultados para "notebook"' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notebook Pro 16' })).toHaveAttribute('href', '/produtos/notebook-pro-16');
    expect(screen.getByRole('link', { name: 'Anterior' })).toHaveAttribute('href', expect.stringContaining('page=1'));
    expect(screen.getByRole('link', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', expect.stringContaining('page=3'));
    expect(screen.queryByLabelText(/especifica/i)).not.toBeInTheDocument();
  });

  it('atualiza query params e reseta para página 1 ao alterar filtros, ordenação e limpar', async () => {
    const u = userEvent.setup();
    mocks.searchParams = new URLSearchParams('q=notebook&marca=Antiga&page=3');
    render(<FiltrosCatalogo categorias={CATS} marcasSugeridas={['VoltCore']} />);
    await u.selectOptions(screen.getByLabelText('Ordenar por'), 'MAIOR_PRECO');
    expect(mocks.push).toHaveBeenLastCalledWith('/busca?q=notebook&marca=Antiga&page=1&ordenacao=MAIOR_PRECO');
    await u.selectOptions(screen.getByLabelText('Categoria'), 'notebooks');
    expect(mocks.push).toHaveBeenLastCalledWith('/busca?q=notebook&marca=Antiga&page=1&categoria=notebooks');
    await u.selectOptions(screen.getByLabelText('Nota média'), '4.5');
    expect(mocks.push).toHaveBeenLastCalledWith('/busca?q=notebook&marca=Antiga&page=1&notaMin=4.5');
    await u.click(screen.getByLabelText('Somente em Estoque'));
    expect(mocks.push).toHaveBeenLastCalledWith('/busca?q=notebook&marca=Antiga&page=1&emEstoque=1');
    await u.clear(screen.getByLabelText('Marca')); await u.type(screen.getByLabelText('Marca'), 'VoltCore');
    await u.type(screen.getByLabelText('Mínimo'), '500'); await u.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
    expect(mocks.push).toHaveBeenLastCalledWith('/busca?q=notebook&marca=VoltCore&page=1&precoMin=500');
    await u.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(mocks.push).toHaveBeenLastCalledWith('/busca?q=notebook&page=1');
  });

  it('exibe estado vazio com sugestões e desabilita bordas da paginação', async () => {
    mocks.requisitarApi.mockImplementation(async (op: { caminho: string }) => op.caminho === '/categorias' ? { dados: { itens: CATS }, status: 200, correlationId: 'c3' } : { dados: { itens: [], page: 1, size: 12, total: 0, sugestoes: ['Notebook'] }, status: 200, correlationId: 'c4' });
    render(await PaginaBusca({ searchParams: Promise.resolve({ q: 'inexistente' }) }));
    expect(mocks.requisitarApi).toHaveBeenCalledWith(expect.objectContaining({ caminho: '/produtos', next: { revalidate: 30, tags: ['catalogo'] } }));
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum produto encontrado para "inexistente"');
    expect(screen.getByRole('link', { name: 'Notebook' })).toHaveAttribute('href', '/busca?q=Notebook');
    expect(screen.getByRole('link', { name: 'Limpar filtros e ver catálogo' })).toHaveAttribute('href', '/busca');
    render(<PaginacaoExplicita paginaAtual={1} totalItens={10} itensPorPagina={12} />);
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  });
});
