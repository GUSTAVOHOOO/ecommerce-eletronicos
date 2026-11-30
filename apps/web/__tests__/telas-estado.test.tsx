import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ cookieAcesso: undefined as string | undefined }));
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({ get: () => (mocks.cookieAcesso ? { value: mocks.cookieAcesso } : undefined) })),
}));

import PaginaContato from '@/app/(loja)/contato/page';
import ErroLoja from '@/app/(loja)/error';
import ProdutoNaoEncontrado from '@/app/(loja)/produtos/[slug]/not-found';
import AcessoNegado from '@/app/acesso-negado/page';
import ErroRota from '@/app/error';
import ErroGlobal from '@/app/global-error';
import PaginaNaoEncontrada from '@/app/not-found';

function criarJwtPapel(papel: string): string {
  const payload = Buffer.from(JSON.stringify({ sub: 'u1', papel })).toString('base64url');
  return `hdr.${payload}.sig`;
}

describe('Telas de estado (404, erros, 403 e /contato)', () => {
  beforeEach(() => {
    mocks.cookieAcesso = undefined;
  });

  it('renderiza 404 com busca direta, atalhos principais e categorias', () => {
    render(<PaginaNaoEncontrada />);
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Página não encontrada' })).toBeInTheDocument();
    const form = screen.getByRole('search');
    expect(form).toHaveAttribute('action', '/busca');
    expect(screen.getByLabelText('Buscar no catálogo')).toHaveAttribute('name', 'q');
    expect(screen.getByRole('link', { name: 'Ir para a página inicial' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Ver todo o catálogo' })).toHaveAttribute('href', '/busca');
    expect(screen.getByRole('link', { name: 'Canais de contato' })).toHaveAttribute('href', '/contato');
    expect(screen.getByRole('link', { name: 'Informática' })).toHaveAttribute('href', '/categorias/informatica');
  });

  it('renderiza variante Produto indisponível com preservação de histórico e botão desabilitado', () => {
    render(<ProdutoNaoEncontrado />);
    expect(screen.getByRole('status')).toHaveTextContent('Preservação de histórico');
    expect(screen.getByRole('heading', { level: 1, name: 'Produto indisponível' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar ao Carrinho' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Ver produtos ativos' })).toHaveAttribute('href', '/busca');
  });

  it('renderiza error.tsx, (loja)/error.tsx e global-error.tsx sem vazar detalhes e suporta retry/reset', async () => {
    const u = userEvent.setup();
    const spyErro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const erroSegredo = Object.assign(new Error('SELECT * FROM segredos'), { digest: 'dgt-991' });
    try {
      const resetRota = vi.fn();
      const { rerender } = render(<ErroRota error={erroSegredo} reset={resetRota} />);
      expect(screen.getByRole('alert')).not.toHaveTextContent('SELECT * FROM segredos');
      expect(screen.getByRole('alert')).toHaveTextContent('dgt-991');
      await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      expect(resetRota).toHaveBeenCalledTimes(1);

      const resetLoja = vi.fn();
      rerender(<ErroLoja error={erroSegredo} reset={resetLoja} />);
      await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      expect(resetLoja).toHaveBeenCalledTimes(1);

      const retryGlobal = vi.fn();
      rerender(<ErroGlobal error={erroSegredo} retry={retryGlobal} />);
      expect(screen.getByRole('heading', { level: 1, name: 'Algo inesperado aconteceu' })).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('dgt-991');
      expect(screen.getByRole('alert')).not.toHaveTextContent('SELECT * FROM segredos');
      await u.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      expect(retryGlobal).toHaveBeenCalledTimes(1);
    } finally {
      spyErro.mockRestore();
    }
  });

  it('renderiza /acesso-negado com ação coerente ao papel da sessão e sem sessão', async () => {
    const { rerender } = render(await AcessoNegado());
    expect(screen.getByRole('heading', { level: 1, name: 'Acesso negado' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para a página inicial' })).toHaveAttribute('href', '/');

    mocks.cookieAcesso = criarJwtPapel('OPERADOR_LOGISTICO');
    rerender(await AcessoNegado());
    expect(screen.getByRole('link', { name: 'Ir para a fila de Pedidos' })).toHaveAttribute('href', '/operacao/pedidos');
    expect(screen.getByRole('link', { name: 'Ir para a página inicial' })).toHaveAttribute('href', '/');

    mocks.cookieAcesso = criarJwtPapel('ADMINISTRADOR');
    rerender(await AcessoNegado());
    expect(screen.getByRole('link', { name: 'Abrir Painel do Administrador' })).toHaveAttribute('href', '/admin');
  });

  it('renderiza página estática /contato com identificação legal, atendimento, DPO e sem formulário', () => {
    const { container } = render(<PaginaContato />);
    expect(screen.getByRole('heading', { level: 1, name: 'Contato e informações legais' })).toBeInTheDocument();
    expect(screen.getByText(/Volt Eletrônicos Comércio de Tecnologia Ltda\./)).toBeInTheDocument();
    expect(screen.getByText('12.345.678/0001-99')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'atendimento@volteletronicos.exemplo' })).toHaveAttribute('href', 'mailto:atendimento@volteletronicos.exemplo');
    expect(screen.getByRole('link', { name: 'privacidade@volteletronicos.exemplo' })).toHaveAttribute('href', 'mailto:privacidade@volteletronicos.exemplo');
    expect(screen.getByText(/90 dias corridos/)).toBeInTheDocument();
    expect(container.querySelector('form')).toBeNull();
  });
});
