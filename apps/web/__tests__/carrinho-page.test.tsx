import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CarrinhoSaida, ItemCarrinhoSaida } from '@/lib/schemas/carrinho';

const mocks = vi.hoisted(() => ({
  obterCarrinho: vi.fn(),
  obterUsuarioOpcional: vi.fn(),
  redirect: vi.fn((destino: string): never => {
    throw new Error(`REDIRECT:${destino}`);
  }),
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/dal', () => ({ obterUsuarioOpcional: mocks.obterUsuarioOpcional }));
vi.mock('@/lib/carrinho', async (orig) => ({ ...(await orig<typeof import('@/lib/carrinho')>()), obterCarrinho: mocks.obterCarrinho }));

import PaginaCarrinho, { metadata } from '@/app/(loja)/carrinho/page';
import { BarraFreteGratis } from '@/components/carrinho/BarraFreteGratis';
import { criarCarrinhoVazio } from '@/lib/carrinho';

const [ID_1, ID_2, ID_3] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174003'];
const mkItem = (p: Partial<ItemCarrinhoSaida> = {}): ItemCarrinhoSaida => ({ produtoId: ID_1, produtoNome: 'Mouse Sem Fio MX', produtoSlug: 'mouse-mx', imagemPrincipalUrl: '/imagens/mouse.webp', quantidade: 2, precoAnteriorCentavos: 10000, precoAtualCentavos: 10000, precoAlterado: false, subtotalCentavos: 20000, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false, ...p });
const mkCarrinho = (p: Partial<CarrinhoSaida> = {}): CarrinhoSaida => ({ ...criarCarrinhoVazio(), id: ID_1, itens: [mkItem()], subtotalCentavos: 20000, totalEstimadoCentavos: 20000, ...p });

describe('Página /carrinho (M2-05)', () => {
  beforeEach(() => {
    mocks.obterCarrinho.mockReset();
    mocks.obterUsuarioOpcional.mockReset();
    mocks.obterUsuarioOpcional.mockResolvedValue(null);
    mocks.redirect.mockClear();
  });

  it('redireciona papéis internos para o destino padrão do papel sem carregar carrinho', async () => {
    mocks.obterUsuarioOpcional.mockResolvedValueOnce({ papel: 'ADMINISTRADOR' });
    await expect(PaginaCarrinho()).rejects.toThrow('REDIRECT:/admin');
    mocks.obterUsuarioOpcional.mockResolvedValueOnce({ papel: 'OPERADOR_LOGISTICO' });
    await expect(PaginaCarrinho()).rejects.toThrow('REDIRECT:/operacao/pedidos');
    expect(mocks.obterCarrinho).not.toHaveBeenCalled();
  });

  it('define metadata e renderiza estado vazio com link para a vitrine', async () => {
    expect(metadata.title).toBe('Carrinho');
    mocks.obterCarrinho.mockResolvedValueOnce(criarCarrinhoVazio());
    render(await PaginaCarrinho());
    expect(mocks.obterCarrinho).toHaveBeenCalledWith({ retorno: '/carrinho' });
    expect(screen.getByRole('heading', { level: 1, name: 'Seu Carrinho' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Seu Carrinho está vazio' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explorar vitrine' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('link', { name: 'Finalizar compra' })).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('renderiza itens, quantidade exibida, resumo em centavos e CTA para /checkout', async () => {
    mocks.obterCarrinho.mockResolvedValueOnce(mkCarrinho({ itens: [mkItem(), mkItem({ produtoId: ID_2, produtoNome: 'Cabo USB-C', produtoSlug: 'cabo-usbc', imagemPrincipalUrl: null, quantidade: 1, precoAtualCentavos: 5000, precoAnteriorCentavos: 5000, subtotalCentavos: 5000 })], subtotalCentavos: 25000, descontoCupomCentavos: 2000, cupomAplicado: 'VOLT10', totalEstimadoCentavos: 23000 }));
    render(await PaginaCarrinho());
    expect(screen.getByText('3 unidades · 2 Produtos')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Mouse Sem Fio MX' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mouse Sem Fio MX' })).toHaveAttribute('href', '/produtos/mouse-mx');
    expect(screen.getByLabelText('Quantidade de Mouse Sem Fio MX')).toHaveTextContent('Quantidade: 2');
    expect(screen.getByText(/R\$\s*100,00\s*\/\s*unid\./)).toBeInTheDocument();
    const resumo = screen.getByRole('complementary', { name: 'Resumo do Pedido' });
    expect(resumo).toHaveTextContent(/R\$\s*250,00.*Desconto \(VOLT10\).*R\$\s*230,00/);
    expect(within(resumo).getByRole('link', { name: 'Finalizar compra' })).toHaveAttribute('href', '/checkout');
  });

  it('calcula barra de progresso de frete grátis abaixo, no limite exato e acima de R$ 299,00', () => {
    const { rerender } = render(<BarraFreteGratis subtotalComDescontoCentavos={20000} />);
    expect(screen.getByRole('progressbar', { name: 'Progresso para Frete grátis' })).toHaveAttribute('value', '66');
    expect(screen.getByText(/Faltam R\$\s*99,01 para liberar Frete grátis/)).toBeInTheDocument();
    rerender(<BarraFreteGratis subtotalComDescontoCentavos={29900} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '99');
    expect(screen.getByText(/Faltam R\$\s*0,01 para liberar Frete grátis/)).toBeInTheDocument();
    rerender(<BarraFreteGratis subtotalComDescontoCentavos={29901} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('value', '100');
    expect(screen.getByText(/Você ganhou Frete grátis neste Pedido/)).toBeInTheDocument();
  });

  it('exibe faixa de avisos D-25 com aria-live para cada tipo de aviso e destaca itens afetados', async () => {
    mocks.obterCarrinho.mockResolvedValueOnce(mkCarrinho({
      itens: [mkItem({ precoAnteriorCentavos: 12000, precoAtualCentavos: 10000, precoAlterado: true }), mkItem({ produtoId: ID_2, produtoNome: 'Hub USB', produtoSlug: 'hub-usb', quantidade: 4, estoqueDisponivel: 2, estoqueInsuficiente: true, subtotalCentavos: 40000 }), mkItem({ produtoId: ID_3, produtoNome: 'Cabo HDMI', produtoSlug: 'cabo-hdmi', produtoDesativado: true, subtotalCentavos: 0 })],
      subtotalCentavos: 60000, totalEstimadoCentavos: 60000,
      avisos: [{ tipo: 'PRECO_ALTERADO', produtoId: ID_1, mensagem: 'O preço do Mouse mudou.' }, { tipo: 'QUANTIDADE_REDUZIDA', produtoId: ID_2, mensagem: 'Quantidade ajustada ao limite.' }, { tipo: 'ESTOQUE_INSUFICIENTE', produtoId: ID_2, mensagem: 'Apenas 2 unidades disponíveis.' }, { tipo: 'PRODUTO_DESATIVADO', produtoId: ID_3, mensagem: 'Cabo HDMI foi desativado.' }],
    }));
    render(await PaginaCarrinho());
    const faixa = screen.getByRole('status', { name: 'Avisos do Carrinho' });
    expect(faixa).toHaveAttribute('aria-live', 'polite');
    for (const texto of ['Preço alterado', 'O preço do Mouse mudou.', 'Quantidade reduzida', 'Estoque reduzido', 'Produto desativado']) expect(within(faixa).getByText(texto)).toBeInTheDocument();
    for (const texto of ['Preço atualizado', 'Apenas 2 em Estoque', 'Produto indisponível', 'Não incluído']) expect(screen.getByText(texto)).toBeInTheDocument();
  });
});
