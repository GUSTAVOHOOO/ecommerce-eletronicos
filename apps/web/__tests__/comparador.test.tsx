import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ replace: vi.fn(), requisitarApi: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }), notFound: vi.fn(), redirect: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitarApi }));
import PaginaComparar from '@/app/(loja)/comparar/page';
import PaginaProduto from '@/app/(loja)/produtos/[slug]/page';
import { CardProduto, type CardProdutoProps } from '@/components/CardProduto';
import { BarraComparacaoSlot } from '@/components/BarraComparacaoSlot';
import { ApiError } from '@/lib/api-error';
import { CHAVE_COMPARADOR_STORAGE, resetarComparador } from '@/lib/comparador-store';

const card = (id: string, nome: string, categoriaId = 'cat-nb'): CardProdutoProps['produto'] => ({ id, nome, slug: id, marca: 'ApexTech', categoriaId, categoriaNome: categoriaId === 'cat-nb' ? 'Notebooks' : 'Monitores', precoOriginalCentavos: 500000, precoAtualCentavos: 450000, emPromocao: true, emEstoque: true, notaMedia: 4.8, totalAvaliacoes: 20, imagemPrincipalUrl: `/imagens/${id}.webp`, maxParcelasSemJuros: 12 });
const detalhe = (id: string, nome: string, preco: number, ram: string, emEstoque = true) => ({ id, nome, slug: id, marca: 'ApexTech', descricao: 'Desc', categoriaId: 'cat-nb', categoriaNome: 'Notebooks', subcategoriaId: 's1', subcategoriaNome: 'Notebooks', precoOriginalCentavos: preco + 50000, precoAtualCentavos: preco, promocaoVigente: { id: 'pr', nome: 'Promo', precoPromocionalCentavos: preco, inicioEm: '2026-01-01T00:00:00Z', fimEm: '2026-12-31T00:00:00Z' }, opcoesParcelamento: [{ parcelas: 12, valorParcelaCentavos: Math.floor(preco / 12), valorTotalCentavos: preco, semJuros: true }], pesoGramas: 1500, emEstoque, estoqueDisponivel: emEstoque ? 5 : 0, maxUnidadesPorPedido: 5, garantiaLegalDias: 90, garantiaContratualMeses: 12, notaMedia: 4.8, totalAvaliacoes: 20, imagens: [{ id: 'i1', url: `/imagens/${id}.webp`, arquivo: `${id}.webp`, ordem: 1, principal: true, larguraPx: 800, alturaPx: 800 }], especificacoes: [{ nome: 'RAM', valor: ram, ordem: 1 }, { nome: 'Wi-Fi', valor: 'Wi-Fi 6E', ordem: 2 }] });
const salvos = () => JSON.parse(window.localStorage.getItem(CHAVE_COMPARADOR_STORAGE) ?? '[]');

describe('Comparador de Produtos (MT-18)', () => {
  beforeEach(() => { resetarComparador(); mocks.replace.mockReset(); mocks.requisitarApi.mockReset(); });
  it('persiste 2 a 4 itens e bloqueia categoria distinta e 5º produto sem corromper seleção', async () => {
    const u = userEvent.setup();
    render(<div>{[card('p1', 'NB 1'), card('p2', 'NB 2'), card('p3', 'NB 3'), card('p4', 'NB 4'), card('p5', 'NB 5'), card('m1', 'Monitor 4K', 'cat-mon')].map((p) => <CardProduto key={p.id} produto={p} />)}<BarraComparacaoSlot /></div>);
    expect(screen.queryByRole('complementary', { name: /Barra de comparação/i })).not.toBeInTheDocument();
    const botoes = screen.getAllByRole('button', { name: 'Comparar' });
    await u.click(botoes[0]!); expect(await screen.findByRole('button', { name: 'Comparar (1)' })).toBeDisabled();
    await u.click(botoes[5]!); expect(screen.getByRole('alert')).toHaveTextContent(/mesma Categoria/i); expect(salvos()).toHaveLength(1);
    for (const idx of [1, 2, 3]) await u.click(botoes[idx]!);
    expect(screen.getByRole('link', { name: 'Comparar (4)' })).toHaveAttribute('href', '/comparar?ids=p1,p2,p3,p4');
    await u.click(botoes[4]!); expect(screen.getByRole('alert')).toHaveTextContent(/Limite de 4 Produtos/i); expect(salvos()).toHaveLength(4);
    await u.click(botoes[5]!); await u.click(screen.getByRole('button', { name: 'Iniciar nova comparação' })); expect(salvos()).toHaveLength(1);
  });
  it('renderiza tabela lado a lado, filtra diferenças, remove item, trata 422 e mostra estado orientativo', async () => {
    const u = userEvent.setup();
    mocks.requisitarApi.mockResolvedValueOnce({ dados: { categoriaId: 'cat-nb', categoriaNome: 'Notebooks', produtos: [detalhe('p1', 'NB Pro', 450000, '16 GB'), detalhe('p2', 'NB Air', 390000, '32 GB', false)], indisponiveis: ['p-off'] }, status: 200, correlationId: 'cid-1' });
    const { rerender } = render(await PaginaComparar({ searchParams: Promise.resolve({ ids: 'p1,p2,p-off' }) }));
    expect(mocks.requisitarApi).toHaveBeenCalledWith({ metodo: 'get', caminho: '/produtos/comparacao', consulta: { ids: 'p1,p2,p-off' }, cache: 'no-store' });
    expect(screen.getByText(/1 Produto Desativado foi removido/i)).toBeInTheDocument();
    const tabela = screen.getByRole('table');
    expect(within(tabela).getByText('16 GB')).toBeInTheDocument(); expect(within(tabela).getAllByText('Wi-Fi 6E')).toHaveLength(2);
    await u.click(screen.getByLabelText('Mostrar apenas diferenças')); expect(within(tabela).queryByText('Wi-Fi 6E')).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Remover NB Pro da comparação' })); expect(mocks.replace).toHaveBeenCalledWith('/comparar');
    rerender(await PaginaComparar({ searchParams: Promise.resolve({}) })); expect(screen.getByRole('heading', { name: /Selecione de 2 a 4 Produtos/i })).toBeInTheDocument();
    mocks.requisitarApi.mockRejectedValueOnce(new ApiError({ status: 422, codigo: 'CATEGORIAS_DIFERENTES', title: 'Erro', detail: 'SQL leak', correlationId: 'cid-2' }));
    rerender(await PaginaComparar({ searchParams: Promise.resolve({ ids: 'p1,m1' }) }));
    expect(screen.getByRole('alert')).toHaveTextContent('Só é possível comparar produtos da mesma categoria.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('SQL leak');
  });

  it('permite marcar Comparar na PDP compartilhando estado, categoria e limite de 2 a 4 itens com CardProduto', async () => {
    const u = userEvent.setup();
    mocks.requisitarApi.mockResolvedValueOnce({ dados: detalhe('p1', 'NB Pro', 450000, '16 GB'), status: 200, correlationId: 'cid-pdp-1' });
    const pdpEl = await PaginaProduto({ params: Promise.resolve({ slug: 'p1' }) });
    const { unmount } = render(<div>{pdpEl}<CardProduto produto={card('p2', 'NB Air')} /><BarraComparacaoSlot /></div>);

    const botoesComparar = screen.getAllByRole('button', { name: 'Comparar' });
    const botaoPdp = botoesComparar[0]!;
    const botaoCard = botoesComparar[1]!;
    expect(botaoPdp).toHaveAttribute('aria-pressed', 'false');

    await u.click(botaoPdp);
    expect(botaoPdp).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('button', { name: 'Comparar (1)' })).toBeDisabled();
    expect(salvos()).toHaveLength(1);

    await u.click(botaoCard);
    expect(screen.getByRole('link', { name: 'Comparar (2)' })).toHaveAttribute('href', '/comparar?ids=p1,p2');

    await u.click(botaoPdp);
    expect(botaoPdp).toHaveAttribute('aria-pressed', 'false');
    expect(salvos()).toHaveLength(1);
    unmount();

    // Testa bloqueio por categoria distinta (UC-CAT-03 1a) e confirmação de nova comparação a partir da PDP
    mocks.requisitarApi.mockResolvedValueOnce({
      dados: { ...detalhe('m1', 'Monitor 4K', 220000, '0 GB'), categoriaId: 'cat-mon', categoriaNome: 'Monitores' },
      status: 200,
      correlationId: 'cid-pdp-mon',
    });
    const pdpMon = await PaginaProduto({ params: Promise.resolve({ slug: 'm1' }) });
    const { unmount: unmountMon } = render(<div>{pdpMon}<BarraComparacaoSlot /></div>);
    await u.click(screen.getByRole('button', { name: 'Comparar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/mesma Categoria/i);
    expect(salvos()).toHaveLength(1);
    await u.click(screen.getByRole('button', { name: 'Iniciar nova comparação' }));
    expect(salvos()).toHaveLength(1);
    expect(salvos()[0]?.id).toBe('m1');
    unmountMon();

    // Testa limite de 4 itens a partir da PDP (UC-CAT-03 1b)
    resetarComparador();
    window.localStorage.setItem(CHAVE_COMPARADOR_STORAGE, JSON.stringify([
      { id: 'p1', nome: 'NB 1', slug: 'p1', categoriaId: 'cat-nb', categoriaNome: 'Notebooks' },
      { id: 'p2', nome: 'NB 2', slug: 'p2', categoriaId: 'cat-nb', categoriaNome: 'Notebooks' },
      { id: 'p3', nome: 'NB 3', slug: 'p3', categoriaId: 'cat-nb', categoriaNome: 'Notebooks' },
      { id: 'p4', nome: 'NB 4', slug: 'p4', categoriaId: 'cat-nb', categoriaNome: 'Notebooks' },
    ]));
    mocks.requisitarApi.mockResolvedValueOnce({ dados: detalhe('p5', 'NB 5', 490000, '32 GB'), status: 200, correlationId: 'cid-pdp-5' });
    const pdp5 = await PaginaProduto({ params: Promise.resolve({ slug: 'p5' }) });
    render(<div>{pdp5}<BarraComparacaoSlot /></div>);
    await u.click(screen.getByRole('button', { name: 'Comparar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Limite de 4 Produtos/i);
    expect(salvos()).toHaveLength(4);
  });
});
