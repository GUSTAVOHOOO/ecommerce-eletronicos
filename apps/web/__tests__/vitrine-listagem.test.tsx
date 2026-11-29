import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/components/SelecionarComparacao', () => ({
  SelecionarComparacao: () => <button>Comparar</button>,
}));
import { ListagemVitrine } from '@/components/ListagemVitrine';
import { CardProdutoVitrine } from '@/components/CardProdutoVitrine';
const id = '123e4567-e89b-42d3-a456-426614174000';
const produto = {
  id,
  nome: 'Fone',
  slug: 'fone',
  marca: 'Marca',
  categoriaId: id,
  categoriaNome: 'Audio',
  subcategoriaId: id,
  subcategoriaNome: 'Fones',
  precoOriginalCentavos: 15000,
  precoAtualCentavos: 10000,
  emPromocao: true,
  emEstoque: false,
  notaMedia: null,
  totalAvaliacoes: 0,
  imagemPrincipalUrl: '/imagens/arquivo.webp',
  maxParcelasSemJuros: 2,
};
describe('Vitrine', () => {
  it('mostra preco vigente, disponibilidade e link para Produto', () => {
    render(<CardProdutoVitrine produto={produto} />);
    expect(screen.getByRole('link', { name: /Fone/ })).toHaveAttribute('href', '/produtos/fone');
    expect(screen.getByText(/100,00/)).toBeInTheDocument();
    expect(screen.getByText('Sem Estoque')).toBeInTheDocument();
  });
  it('oferece sugestoes e limpeza para busca vazia', () => {
    render(
      <ListagemVitrine
        titulo="Busca"
        categorias={[]}
        params={{ busca: 'fone' }}
        resultado={{ itens: [], page: 1, size: 20, total: 0, sugestoes: ['fone sem fio'] }}
      />,
    );
    expect(screen.getByText('Nenhum Produto encontrado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'fone sem fio' })).toHaveAttribute(
      'href',
      '/busca?busca=fone%20sem%20fio',
    );
  });
  it('preserva filtros na pagina seguinte', () => {
    render(
      <ListagemVitrine
        titulo="Busca"
        categorias={[]}
        params={{ busca: 'fone', emEstoque: 'true', page: '1' }}
        resultado={{ itens: [produto], page: 1, size: 1, total: 2, sugestoes: [] }}
      />,
    );
    expect(screen.getByRole('link', { name: /xima/ })).toHaveAttribute(
      'href',
      '?busca=fone&emEstoque=true&page=2',
    );
  });
});
