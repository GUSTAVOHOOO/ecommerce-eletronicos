import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({ requisitarApi: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitarApi }));

import ErroLoja from '@/app/(loja)/error';
import PaginaInicialLoja from '@/app/(loja)/page';

const CATEGORIAS = [
  { id: 'cat-1', nome: 'Informática', slug: 'informatica', ordem: 1, subcategorias: [{ id: 'sub-1', nome: 'Notebooks', slug: 'notebooks', ordem: 1 }] },
  { id: 'cat-2', nome: 'Áudio', slug: 'audio', ordem: 2, subcategorias: [{ id: 'sub-2', nome: 'Fones de Ouvido', slug: 'fones-de-ouvido', ordem: 1 }] },
];

const PRODUTOS = [
  {
    id: 'prod-1', nome: 'Notebook Ultra Slim 15', slug: 'notebook-ultra-slim-15', marca: 'VoltCore',
    categoriaId: 'cat-1', categoriaNome: 'Informática', subcategoriaId: 'sub-1', subcategoriaNome: 'Notebooks',
    precoOriginalCentavos: 389900, precoAtualCentavos: 349900, emPromocao: true, emEstoque: true,
    notaMedia: 4.8, totalAvaliacoes: 24, imagemPrincipalUrl: '/imagens/p1.webp', maxParcelasSemJuros: 12,
  },
  {
    id: 'prod-2', nome: 'Fone ANC Studio', slug: 'fone-anc-studio', marca: 'SoundGrid',
    categoriaId: 'cat-2', categoriaNome: 'Áudio', subcategoriaId: 'sub-2', subcategoriaNome: 'Fones de Ouvido',
    precoOriginalCentavos: 120000, precoAtualCentavos: 120000, emPromocao: false, emEstoque: true,
    notaMedia: 4.9, totalAvaliacoes: 10, imagemPrincipalUrl: '/imagens/p2.webp', maxParcelasSemJuros: 12,
  },
];

describe('PaginaInicialLoja (Home sob grupo loja)', () => {
  beforeEach(() => {
    mocks.requisitarApi.mockReset();
  });

  it('consome /categorias e /produtos via lib/api.ts com cache explícito e renderiza links corretos', async () => {
    mocks.requisitarApi.mockImplementation(async (opcoes: { caminho: string }) =>
      opcoes.caminho === '/categorias'
        ? { dados: { itens: CATEGORIAS }, status: 200, correlationId: 'cid-cat' }
        : { dados: { itens: PRODUTOS, page: 1, size: 8, total: 2, sugestoes: [] }, status: 200, correlationId: 'cid-prod' },
    );

    render(await PaginaInicialLoja());

    expect(mocks.requisitarApi).toHaveBeenCalledWith({ metodo: 'get', caminho: '/categorias', next: { revalidate: 300, tags: ['categorias'] } });
    expect(mocks.requisitarApi).toHaveBeenCalledWith({
      metodo: 'get', caminho: '/produtos', consulta: { page: 1, size: 8, ordenacao: 'RELEVANCIA' }, next: { revalidate: 60, tags: ['catalogo'] },
    });
    expect(screen.getByText('Catálogo organizado em dois níveis para encontrar Especificações com rapidez.')).toBeInTheDocument();
    expect(screen.queryByText(/filtrar especifica/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Notebook Ultra Slim 15' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver produto em destaque' })).toHaveAttribute('href', '/produtos/notebook-ultra-slim-15');
    expect(screen.getByRole('link', { name: 'Informática' })).toHaveAttribute('href', '/categorias/informatica');
    expect(screen.getByRole('link', { name: 'Notebooks' })).toHaveAttribute('href', '/categorias/notebooks');
    expect(screen.getByRole('link', { name: 'Áudio' })).toHaveAttribute('href', '/categorias/audio');
    expect(screen.getByRole('link', { name: 'Fones de Ouvido' })).toHaveAttribute('href', '/categorias/fones-de-ouvido');
    expect(screen.getByRole('link', { name: 'Notebook Ultra Slim 15' })).toHaveAttribute('href', '/produtos/notebook-ultra-slim-15');
    expect(screen.getByRole('link', { name: 'Fone ANC Studio' })).toHaveAttribute('href', '/produtos/fone-anc-studio');
  });

  it('exibe fallback amigável quando catálogo e categorias estão vazios', async () => {
    mocks.requisitarApi.mockResolvedValue({ dados: { itens: [], page: 1, size: 8, total: 0, sugestoes: [] }, status: 200, correlationId: 'cid-vazio' });

    render(await PaginaInicialLoja());

    expect(screen.getByRole('heading', { level: 1, name: 'Hardware e eletrônicos com especificações claras' })).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma categoria disponível no momento/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum produto disponível no momento');
    expect(screen.getByRole('link', { name: 'Ir para a busca' })).toHaveAttribute('href', '/busca');
  });

  it('relança falha de /produtos para app/(loja)/error.tsx com botão Tentar de novo sem vazar detalhes', async () => {
    const u = userEvent.setup();
    const erroApi = new ApiError({
      status: 503,
      codigo: 'ERRO_INTERNO',
      title: 'Indisponível',
      detail: 'ECONNREFUSED interno',
      correlationId: 'cid-home-503',
    });
    mocks.requisitarApi.mockImplementation(async (opcoes: { caminho: string }) => {
      if (opcoes.caminho === '/categorias') return { dados: { itens: CATEGORIAS }, status: 200, correlationId: 'cid-cat' };
      throw erroApi;
    });

    await expect(PaginaInicialLoja()).rejects.toBe(erroApi);

    const retry = vi.fn();
    const spyErro = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      render(<ErroLoja error={erroApi} retry={retry} />);
      const alerta = screen.getByRole('alert');
      expect(alerta).toHaveTextContent('Não foi possível carregar o catálogo');
      expect(alerta).toHaveTextContent('cid-home-503');
      expect(alerta).not.toHaveTextContent('ECONNREFUSED');
      await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      expect(retry).toHaveBeenCalledTimes(1);
    } finally {
      spyErro.mockRestore();
    }
  });

  it('mantém vitrine de produtos quando apenas /categorias falha', async () => {
    mocks.requisitarApi.mockImplementation(async (opcoes: { caminho: string }) => {
      if (opcoes.caminho === '/categorias') throw new Error('falha categorias');
      return { dados: { itens: PRODUTOS, page: 1, size: 8, total: 2, sugestoes: [] }, status: 200, correlationId: 'cid-prod' };
    });

    render(await PaginaInicialLoja());

    expect(screen.getByRole('heading', { level: 1, name: 'Notebook Ultra Slim 15' })).toBeInTheDocument();
    expect(screen.getByText(/Nenhuma categoria disponível no momento/i)).toBeInTheDocument();
  });
});
