import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  searchParams: new URLSearchParams(),
  requisitarApi: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  useSearchParams: () => mocks.searchParams,
}));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitarApi }));
vi.mock('@/components/AlternadorTema', () => ({ AlternadorTema: () => null }));

import LayoutLoja from '@/app/(loja)/layout';
import { BarraBusca, type CategoriaNavegacao } from '@/components/BarraBusca';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';

const CATEGORIAS: CategoriaNavegacao[] = [
  { id: '1', nome: 'Informática', slug: 'informatica', subcategorias: [{ id: '11', nome: 'Notebooks', slug: 'notebooks' }] },
  { id: '2', nome: 'Áudio', slug: 'audio', subcategorias: [{ id: '21', nome: 'Fones de Ouvido', slug: 'fones-de-ouvido' }] },
];

describe('BarraBusca e LayoutLoja', () => {
  beforeEach(() => {
    mocks.push.mockReset();
    mocks.requisitarApi.mockReset();
    mocks.searchParams = new URLSearchParams();
  });

  it('redireciona para /categorias/[slug] em nome exato normalizado via teclado', async () => {
    const usuario = userEvent.setup();
    render(<BarraBusca categorias={CATEGORIAS} />);
    const campo = screen.getByRole('searchbox', { name: 'Buscar produtos' });

    await usuario.tab();
    expect(campo).toHaveFocus();
    await usuario.type(campo, '  informatica  {Enter}');
    expect(mocks.push).toHaveBeenLastCalledWith('/categorias/informatica');

    await usuario.clear(campo);
    await usuario.type(campo, 'AUDIO{Enter}');
    expect(mocks.push).toHaveBeenLastCalledWith('/categorias/audio');

    await usuario.clear(campo);
    await usuario.type(campo, 'fones de ouvido{Enter}');
    expect(mocks.push).toHaveBeenLastCalledWith('/categorias/fones-de-ouvido');
  });

  it('navega para /busca?q=... para termos livres e ignora busca vazia', async () => {
    const usuario = userEvent.setup();
    render(<BarraBusca categorias={CATEGORIAS} />);
    const campo = screen.getByRole('searchbox', { name: 'Buscar produtos' });
    const botao = screen.getByRole('button', { name: 'Buscar' });

    await usuario.click(botao);
    expect(mocks.push).not.toHaveBeenCalled();

    await usuario.type(campo, 'notebook gamer');
    await usuario.tab();
    expect(botao).toHaveFocus();
    await usuario.keyboard('{Enter}');
    expect(mocks.push).toHaveBeenCalledWith('/busca?q=notebook+gamer');
  });

  it('renderiza LayoutLoja com landmarks semânticos e categorias da API', async () => {
    mocks.requisitarApi.mockResolvedValue({ dados: { itens: CATEGORIAS }, status: 200, correlationId: 'cid-1' });
    render(await LayoutLoja({ children: <h1>Vitrine</h1> }));

    expect(mocks.requisitarApi).toHaveBeenCalledWith({ metodo: 'get', caminho: '/categorias', next: { revalidate: 300, tags: ['categorias'] } });
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('search', { name: 'Buscar produtos' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Categorias principais' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'conteudo');
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Informática' })).toHaveAttribute('href', '/categorias/informatica');
    expect(screen.getByRole('link', { name: 'Áudio' })).toHaveAttribute('href', '/categorias/audio');
    expect(screen.queryByRole('link', { name: /design system|tokens/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Design System|Tokens/)).not.toBeInTheDocument();
  });

  it('sincroniza o campo de busca com ?q= da URL via useSearchParams (ROTA-14/ROTA-15)', () => {
    mocks.searchParams = new URLSearchParams('q=notebook+gamer');
    const { rerender } = render(<BarraBusca categorias={CATEGORIAS} />);
    expect(screen.getByRole('searchbox', { name: 'Buscar produtos' })).toHaveValue('notebook gamer');

    mocks.searchParams = new URLSearchParams('q=monitor+4k');
    rerender(<BarraBusca categorias={CATEGORIAS} />);
    expect(screen.getByRole('searchbox', { name: 'Buscar produtos' })).toHaveValue('monitor 4k');

    mocks.searchParams = new URLSearchParams();
    rerender(<BarraBusca categorias={CATEGORIAS} />);
    expect(screen.getByRole('searchbox', { name: 'Buscar produtos' })).toHaveValue('');
  });

  it('CabecalhoVitrine omite /design-system e o link duplicado /enderecos, mantendo /conta', () => {
    const { rerender } = render(
      <CabecalhoVitrine categorias={CATEGORIAS} rotaAtiva="conta" clienteLogado={false} quantidadeCarrinho={0} />,
    );
    expect(screen.queryByRole('link', { name: /design system|tokens/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Endereços' })).not.toBeInTheDocument();
    const linkConta = screen.getByRole('link', { name: 'Conta' });
    expect(linkConta).toHaveAttribute('href', '/conta');
    expect(linkConta).toHaveAttribute('aria-current', 'page');

    rerender(
      <CabecalhoVitrine categorias={CATEGORIAS} rotaAtiva="enderecos" clienteLogado={false} quantidadeCarrinho={0} />,
    );
    expect(screen.queryByRole('link', { name: 'Endereços' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Conta' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: /Painel|Operação|Meus pedidos/ })).not.toBeInTheDocument();

    rerender(<CabecalhoVitrine categorias={CATEGORIAS} papel="ADMINISTRADOR" clienteLogado={false} quantidadeCarrinho={0} />);
    expect(screen.getByRole('link', { name: 'Painel' })).toHaveAttribute('href', '/admin');

    rerender(<CabecalhoVitrine categorias={CATEGORIAS} papel="OPERADOR_LOGISTICO" clienteLogado={false} quantidadeCarrinho={0} />);
    expect(screen.getByRole('link', { name: 'Operação' })).toHaveAttribute('href', '/operacao/pedidos');

    rerender(<CabecalhoVitrine categorias={CATEGORIAS} papel="CLIENTE" clienteLogado={false} quantidadeCarrinho={0} />);
    expect(screen.getByRole('link', { name: 'Meus pedidos' })).toHaveAttribute('href', '/pedidos');
  });
});
