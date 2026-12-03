import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({ requisitarApi: vi.fn(), notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND'); }) }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitarApi }));

import PaginaProduto from '@/app/(loja)/produtos/[slug]/page';
import { AvaliacoesProduto } from '@/components/AvaliacoesProduto';
import { CalculadoraFreteCep } from '@/components/CalculadoraFreteCep';
import { EspecificacoesProduto } from '@/components/EspecificacoesProduto';

const PRODUTO_ID = '50000000-0000-4000-8000-000000000001';
const AVALIACOES = [
  { id: '70000000-0000-4000-8000-000000000001', autorNome: 'Ana Silva', nota: 5, comentario: 'Excelente desempenho.', criadoEm: '2026-11-20T12:00:00Z', atualizadoEm: '2026-11-20T12:00:00Z' },
  { id: '70000000-0000-4000-8000-000000000002', autorNome: 'Cliente', nota: 4, comentario: null, criadoEm: '2026-11-18T12:00:00Z', atualizadoEm: '2026-11-18T12:00:00Z' },
];
const PRODUTO = {
  id: PRODUTO_ID, nome: 'Notebook ProBook X16', slug: 'notebook-probook-x16', marca: 'ApexTech', descricao: 'Notebook técnico.',
  categoriaId: 'cat-1', categoriaNome: 'Informática', categoriaSlug: 'informatica', subcategoriaId: 'sub-1', subcategoriaNome: 'Notebooks', subcategoriaSlug: 'notebooks', precoOriginalCentavos: 549900, precoAtualCentavos: 469900,
  promocaoVigente: null, opcoesParcelamento: [], pesoGramas: 1680, emEstoque: true, estoqueDisponivel: 10, maxUnidadesPorPedido: 5,
  garantiaLegalDias: 90 as const, garantiaContratualMeses: 12, notaMedia: 4.5, totalAvaliacoes: 8, imagens: [],
  especificacoes: [{ nome: 'Armazenamento', valor: '512 GB SSD', ordem: 2 }, { nome: 'Memória RAM', valor: '16 GB', ordem: 1 }],
};

describe('MT-17: módulos complementares da PDP (frete, especificações e avaliações)', () => {
  beforeEach(() => { mocks.requisitarApi.mockReset(); mocks.notFound.mockClear(); });

  it('calcula frete por CEP sem login, valida CEP inválido e trata 503 RFC 9457 sem vazar detalhe', async () => {
    const u = userEvent.setup();
    render(<CalculadoraFreteCep produtoId={PRODUTO_ID} pesoGramas={1680} />);
    const campo = screen.getByLabelText(/Calcular Frete e prazo/i);
    await u.type(campo, '123'); await u.click(screen.getByRole('button', { name: 'Calcular' }));
    expect(await screen.findByText('Informe um CEP válido com 8 dígitos.')).toHaveAttribute('role', 'alert');
    expect(mocks.requisitarApi).not.toHaveBeenCalled();

    mocks.requisitarApi.mockResolvedValueOnce({ dados: { cep: '01310100', regiaoFreteDigito: '0', pesoTotalGramas: 1680, valorCentavos: 1990, freteGratis: false, prazoEntregaDiasUteis: 2, faltaParaFreteGratisCentavos: 10000 }, status: 200, correlationId: 'c1' });
    await u.clear(campo); await u.type(campo, '01310-100'); await u.click(screen.getByRole('button', { name: 'Calcular' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(/R\$\s*19,90/); expect(status).toHaveTextContent(/até 2 dias úteis/i);
    expect(mocks.requisitarApi).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'post', caminho: '/frete/calcular', cache: 'no-store', corpo: { cep: '01310100', itens: [{ produtoId: PRODUTO_ID, quantidade: 1 }] } }));
    expect(mocks.requisitarApi.mock.calls[0]?.[0]).not.toHaveProperty('tokenAcesso');

    mocks.requisitarApi.mockRejectedValueOnce(new ApiError({ status: 503, codigo: 'ERRO_INTERNO', title: 'Indisponível', detail: 'stack trace interno', correlationId: 'c2' }));
    await u.click(screen.getByRole('button', { name: 'Calcular' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/temporariamente indisponível/i); expect(alerta.textContent).not.toContain('stack trace');
  });

  it('renderiza especificações em acordeão semântico no mobile e visíveis no desktop (md:block)', async () => {
    const u = userEvent.setup();
    render(<EspecificacoesProduto produtoNome="Notebook ProBook X16" especificacoes={PRODUTO.especificacoes} />);
    const botao = screen.getByRole('button', { name: /Especificações técnicas/i });
    const painel = document.getElementById('painel-especificacoes');
    expect(botao).toHaveAttribute('aria-expanded', 'false'); expect(painel).toHaveClass('hidden', 'md:block');
    await u.click(botao);
    await waitFor(() => expect(botao).toHaveAttribute('aria-expanded', 'true'));
    expect(painel).toHaveClass('block');
    const linhas = within(screen.getByRole('table')).getAllByRole('row');
    expect(linhas[0]).toHaveTextContent('Memória RAM'); expect(linhas[1]).toHaveTextContent('Armazenamento');
  });

  it('integra PDP com avaliações paginadas via URL e controles explícitos Anterior/Próxima', async () => {
    mocks.requisitarApi
      .mockResolvedValueOnce({ dados: PRODUTO, status: 200, correlationId: 'c1' })
      .mockResolvedValueOnce({ dados: { itens: AVALIACOES, page: 1, size: 5, total: 8 }, status: 200, correlationId: 'c2' });
    const { rerender } = render(await PaginaProduto({ params: Promise.resolve({ slug: PRODUTO.slug }), searchParams: Promise.resolve({ paginaAvaliacoes: 'abc' }) }));
    expect(mocks.requisitarApi).toHaveBeenNthCalledWith(1, expect.objectContaining({ metodo: 'get', caminho: '/produtos/{slug}', parametrosCaminho: { slug: PRODUTO.slug }, next: { revalidate: 60, tags: ['catalogo', `produto:${PRODUTO.slug}`] } }));
    expect(mocks.requisitarApi).toHaveBeenNthCalledWith(2, expect.objectContaining({ metodo: 'get', caminho: '/produtos/{produtoId}/avaliacoes', parametrosCaminho: { produtoId: PRODUTO_ID }, consulta: { page: 1, size: 5 }, next: { revalidate: 60, tags: [`avaliacoes:${PRODUTO_ID}`] } }));
    const secao = screen.getByRole('region', { name: /Avaliações de Clientes/i });
    expect(within(secao).getByText('Ana Silva')).toBeInTheDocument(); expect(within(secao).getByText('Avaliação sem comentário.')).toBeInTheDocument();
    expect(within(secao).getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(within(secao).getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', `/produtos/${PRODUTO.slug}?paginaAvaliacoes=2#avaliacoes`);

    rerender(<AvaliacoesProduto slug={PRODUTO.slug} notaMedia={4.5} totalAvaliacoes={8} avaliacoes={AVALIACOES} paginaAtual={2} itensPorPagina={5} totalPaginado={8} />);
    expect(screen.getByRole('link', { name: 'Anterior' })).toHaveAttribute('href', `/produtos/${PRODUTO.slug}?paginaAvaliacoes=1#avaliacoes`);
    expect(screen.getByRole('link', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  });
});
