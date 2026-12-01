import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: mocks.redirect }));
import { alternarStatusProdutoAdmin, criarProdutoAdmin } from '@/app/(admin)/admin/produtos/actions';
import NovoProdutoAdminPage from '@/app/(admin)/admin/produtos/novo/page';
import AdminProdutosPage from '@/app/(admin)/admin/produtos/page';
import { FormProduto } from '@/components/admin/FormProduto';

const [CAT_1, SUB_1, PROD_1, PROD_2] = ['123e4567-e89b-42d3-a456-426614174000', '223e4567-e89b-42d3-a456-426614174000', '323e4567-e89b-42d3-a456-426614174000', '423e4567-e89b-42d3-a456-426614174000'];
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: CAT_1, papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const cats = { itens: [{ id: CAT_1, categoriaPaiId: null, nivel: 1 as const, nome: 'Áudio', slug: 'audio', ordem: 0, totalProdutos: 2, subcategorias: [{ id: SUB_1, categoriaPaiId: CAT_1, nivel: 2 as const, nome: 'Fones', slug: 'fones', ordem: 0, totalProdutos: 2 }] }] };
const prod = (id: string, nome: string, slug: string, ativo: boolean, imgs: number) => ({ id, nome, slug, marca: 'Volt', descricao: 'Som HD', categoriaId: CAT_1, categoriaNome: 'Áudio', subcategoriaId: SUB_1, subcategoriaNome: 'Fones', precoCentavos: 29900, promocaoVigente: null, pesoGramas: 250, estoque: 3, estoqueMinimo: 5, abaixoEstoqueMinimo: true, garantiaContratualMeses: 12, ativo, notaMedia: null, totalAvaliacoes: 0, imagens: imgs ? [{ id: CAT_1, url: '/imagens/a.webp', arquivo: 'a.webp', ordem: 1, principal: true, larguraPx: 800, alturaPx: 800 }] : [], especificacoes: [{ nome: 'Conexão', valor: 'USB-C', ordem: 0 }], criadoEm: '2026-01-01T00:00:00Z', atualizadoEm: '2026-01-01T00:00:00Z' });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Admin Produtos: actions, listagem, novo e FormProduto (M4-07)', () => {
  it('criarProdutoAdmin valida entrada, revalida catalogo e redireciona fora do callback', async () => {
    expect((await criarProdutoAdmin({ nome: 'A' })).ok).toBe(false); expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson(prod(PROD_1, 'Fone X', 'fone-x', false, 0), 201)).mockResolvedValueOnce(resJson({ codigo: 'HIERARQUIA_CATEGORIA_INVALIDA', title: '422', detail: 'Subcategoria inválida' }, 422));
    await expect(criarProdutoAdmin({ nome: 'Fone X', marca: 'Volt', descricao: 'Som HD', precoCentavos: 29900, categoriaId: SUB_1, pesoGramas: 250 })).rejects.toThrow(`REDIRECT:/admin/produtos/${PROD_1}`);
    expect(mocks.fetch.mock.calls[0]![0]).toBe('http://api.test/v1/admin/produtos');
    expect(mocks.updateTag).toHaveBeenCalledWith('catalogo'); expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/produtos');
    expect(mocks.updateTag.mock.invocationCallOrder[0]!).toBeLessThan(mocks.redirect.mock.invocationCallOrder[0]!);
    expect(await criarProdutoAdmin({ nome: 'Fone X', marca: 'Volt', descricao: 'Som HD', precoCentavos: 29900, categoriaId: CAT_1, pesoGramas: 250 })).toEqual({ ok: false, errors: { categoriaId: ['Selecione uma subcategoria de nível 2 válida.'] } });
  });
  it('alternarStatusProdutoAdmin trata 409 sem imagem e revalida catalogo + produto:<slug> ao desativar', async () => {
    mocks.fetch.mockResolvedValueOnce(resJson({ codigo: 'PRODUTO_SEM_IMAGEM', title: '409', detail: 'Sem imagem' }, 409)).mockResolvedValueOnce(resJson(prod(PROD_1, 'Fone X', 'fone-x', true, 1))).mockResolvedValueOnce(resJson(prod(PROD_1, 'Fone X', 'fone-x', false, 1)));
    expect(await alternarStatusProdutoAdmin(PROD_1, true)).toEqual({ ok: false, codigo: 'PRODUTO_SEM_IMAGEM', erro: 'Envie pelo menos uma imagem antes de ativar este produto.' });
    expect(mocks.updateTag).not.toHaveBeenCalled();
    expect(await alternarStatusProdutoAdmin(PROD_1, true)).toEqual({ ok: true, ativo: true }); expect(mocks.updateTag).toHaveBeenCalledWith('catalogo');
    expect(await alternarStatusProdutoAdmin(PROD_1, false)).toEqual({ ok: true, ativo: false }); expect(mocks.updateTag).toHaveBeenCalledWith('produto:fone-x'); expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/produtos');
  });
  it('AdminProdutosPage aplica filtros na URL, paginação, atalhos e erro sem imagem', async () => {
    mocks.fetch.mockResolvedValueOnce(resJson(adminConta)).mockResolvedValueOnce(resJson({ itens: [prod(PROD_1, 'Fone Ativo', 'fone-ativo', true, 1), prod(PROD_2, 'Cabo Novo', 'cabo-novo', false, 0)], page: 1, size: 20, total: 2 })).mockResolvedValueOnce(resJson(cats));
    render(await AdminProdutosPage({ searchParams: Promise.resolve({ q: 'Fone', categoriaId: SUB_1, ativo: 'true', abaixoEstoqueMinimo: 'true', page: '1', erro: 'sem-imagem' }) }));
    expect(mocks.fetch.mock.calls[1]![0]).toBe(`http://api.test/v1/admin/produtos?busca=Fone&categoriaId=${SUB_1}&ativo=true&abaixoEstoqueMinimo=true&page=1`);
    expect(screen.getByRole('alert')).toHaveTextContent('Envie pelo menos uma imagem antes de ativar este produto.');
    expect(screen.getByRole('link', { name: 'Novo produto' })).toHaveAttribute('href', '/admin/produtos/novo');
    const linhas = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(within(linhas[0]!).getByRole('link', { name: 'Estoque' })).toHaveAttribute('href', `/admin/produtos/${PROD_1}/estoque`);
    expect(within(linhas[0]!).getByRole('link', { name: 'Promoções' })).toHaveAttribute('href', `/admin/produtos/${PROD_1}/promocoes`);
    expect(within(linhas[0]!).getByRole('button', { name: 'Desativar' })).toBeInTheDocument(); expect(within(linhas[1]!).getByRole('button', { name: 'Ativar' })).toBeInTheDocument();
  });
  it('AdminProdutosPage remonta formulario de filtros ao limpar query (DEF-05)', async () => {
    mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : u.includes('/admin/categorias') ? cats : { itens: [prod(PROD_1, 'Fone Ativo', 'fone-ativo', true, 1)], page: 1, size: 20, total: 1 }));
    const { rerender } = render(await AdminProdutosPage({ searchParams: Promise.resolve({ ativo: 'false' }) }));
    const formFiltrado = screen.getByRole('form', { name: 'Filtros de produtos' });
    expect(screen.getByLabelText('Situação')).toHaveValue('false');
    rerender(await AdminProdutosPage({ searchParams: Promise.resolve({}) }));
    const formLimpo = screen.getByRole('form', { name: 'Filtros de produtos' });
    expect(formLimpo).not.toBe(formFiltrado);
    expect(screen.getByLabelText('Situação')).toHaveValue('');
  });
  it('NovoProdutoAdminPage e FormProduto validam, gerenciam especificações e enviam payload com estoqueMinimo 5', async () => {
    const u = userEvent.setup();
    mocks.fetch.mockResolvedValueOnce(resJson(adminConta)).mockResolvedValueOnce(resJson(cats));
    render(await NovoProdutoAdminPage());
    expect(screen.getByRole('heading', { name: 'Novo produto' })).toBeInTheDocument(); expect(screen.getByLabelText('Estoque mínimo')).toHaveValue(5);
    cleanup();
    const aoEnviar = vi.fn().mockResolvedValueOnce({ ok: false, erro: 'Falha ao salvar.' }).mockResolvedValueOnce({ ok: true, mensagem: 'Atualizado!' });
    render(<FormProduto categorias={cats.itens} produtoInicial={prod(PROD_1, 'Fone Pro', 'fone-pro', false, 0)} aoEnviar={aoEnviar} />);
    expect(screen.getByLabelText('Slug (somente leitura)')).toHaveValue('fone-pro');
    await u.click(screen.getByRole('button', { name: 'Adicionar especificação' }));
    await u.type(screen.getByLabelText('Nome da especificação 2'), 'Driver'); await u.type(screen.getByLabelText('Valor da especificação 2'), '40 mm');
    await u.click(screen.getByRole('button', { name: 'Remover especificação 1' })); await u.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Falha ao salvar.'), { timeout: 5_000 });
    const botaoSalvar = await screen.findByRole('button', { name: 'Salvar alterações' }, { timeout: 5_000 });
    await waitFor(() => expect(botaoSalvar).toBeEnabled(), { timeout: 5_000 });
    await u.click(botaoSalvar);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Atualizado!'), { timeout: 5_000 });
    expect(aoEnviar).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Fone Pro', categoriaId: SUB_1, estoqueMinimo: 5, especificacoes: [{ nome: 'Driver', valor: '40 mm', ordem: 0 }] }));
  }, 20_000);
});