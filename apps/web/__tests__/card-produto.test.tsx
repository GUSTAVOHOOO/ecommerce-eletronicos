import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ErroLoja from '@/app/(loja)/error';
import CarregandoLoja from '@/app/(loja)/loading';
import { CardProduto, type CardProdutoProps } from '@/components/CardProduto';

const BASE: CardProdutoProps['produto'] = {
  id: 'prod-1', nome: 'Notebook ProBook X16 16GB 512GB', slug: 'notebook-probook-x16', marca: 'ApexTech',
  categoriaId: 'cat-1', precoOriginalCentavos: 549900, precoAtualCentavos: 429900, emPromocao: false,
  emEstoque: true, notaMedia: 4.8, totalAvaliacoes: 42, imagemPrincipalUrl: '/imagens/probook-x16.webp', maxParcelasSemJuros: 12,
};

describe('CardProduto e fronteiras de catálogo', () => {
  it('renderiza cenário normal com imagem WebP, nota, BRL, parcelamento e ações', async () => {
    const usuario = userEvent.setup();
    const [onCarrinho, onDesejos, onComparar] = [vi.fn(), vi.fn(), vi.fn()];
    render(<CardProduto produto={BASE} onAdicionarCarrinho={onCarrinho} onAlternarListaDesejos={onDesejos} onAlternarComparacao={onComparar} />);
    expect(screen.getByRole('img', { name: 'Notebook ProBook X16 16GB 512GB — ApexTech' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: BASE.nome })).toHaveAttribute('href', '/produtos/notebook-probook-x16');
    expect(screen.getByText('4,8 (42)')).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*4\.299,00/)).toBeInTheDocument();
    expect(screen.getByText(/em até 12x de R\$\s*358,25 sem juros/)).toBeInTheDocument();
    expect(screen.getByText('Em Estoque')).toBeInTheDocument();
    await usuario.click(screen.getByRole('button', { name: 'Adicionar ao Carrinho' }));
    await usuario.click(screen.getByRole('button', { name: /Lista de Desejos/i }));
    await usuario.click(screen.getByRole('button', { name: 'Comparar' }));
    expect(onCarrinho).toHaveBeenCalledWith('prod-1');
    expect(onDesejos).toHaveBeenCalledWith('prod-1');
    expect(onComparar).toHaveBeenCalledWith('prod-1');
  });

  it('renderiza cenário promocional com preço riscado e omite parcelamento abaixo de R$ 50', () => {
    render(<CardProduto produto={{ ...BASE, emPromocao: true, precoOriginalCentavos: 10000, precoAtualCentavos: 8000, maxParcelasSemJuros: 2 }} />);
    expect(screen.getByText('-20% Promoção')).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*100,00/)).toHaveClass('line-through');
    expect(screen.getByText(/R\$\s*80,00/)).toBeInTheDocument();
    expect(screen.queryByText(/sem juros/i)).not.toBeInTheDocument();
  });

  it('renderiza cenário esgotado com placeholder, sem avaliação e bloqueio de comparação', async () => {
    const usuario = userEvent.setup();
    const onComparar = vi.fn();
    render(<CardProduto produto={{ ...BASE, emEstoque: false, notaMedia: null, totalAvaliacoes: 0, imagemPrincipalUrl: null }} comparacaoBloqueada onAlternarComparacao={onComparar} />);
    expect(screen.getByText('Imagem indisponível')).toBeInTheDocument();
    expect(screen.getAllByText('Esgotado')).toHaveLength(2);
    expect(screen.getByText('Sem Avaliações')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Indisponível' })).toBeDisabled();
    await usuario.click(screen.getByRole('button', { name: 'Comparar' }));
    expect(onComparar).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Limite de 4 Produtos atingido na comparação.');
  });

  it('renderiza loading.tsx e error.tsx com retry acessível sem vazar stack trace', async () => {
    const usuario = userEvent.setup();
    const retry = vi.fn();
    const erroEspia = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<CarregandoLoja />);
    expect(screen.getByRole('status', { name: 'Carregando catálogo' })).toHaveAttribute('aria-busy', 'true');
    rerender(<ErroLoja error={Object.assign(new Error('SQL syntax stack leak'), { digest: 'err-42' })} retry={retry} />);
    const alerta = screen.getByRole('alert');
    expect(alerta).not.toHaveTextContent('SQL syntax stack leak');
    expect(alerta).toHaveTextContent('err-42');
    await usuario.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(retry).toHaveBeenCalledTimes(1);
    erroEspia.mockRestore();
  });
});
