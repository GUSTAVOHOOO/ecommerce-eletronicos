import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), refresh: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh }) }));
import { atualizarProdutoAdmin, removerImagemProdutoAdmin, reordenarImagensProdutoAdmin } from '@/app/(admin)/admin/produtos/[id]/actions';
import DetalheProdutoAdminPage from '@/app/(admin)/admin/produtos/[id]/page';

const [CAT_1, SUB_1, PROD_1, IMG_1, IMG_2] = ['123e4567-e89b-42d3-a456-426614174000', '223e4567-e89b-42d3-a456-426614174000', '323e4567-e89b-42d3-a456-426614174000', '423e4567-e89b-42d3-a456-426614174000', '523e4567-e89b-42d3-a456-426614174000'];
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: CAT_1, papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const cats = { itens: [{ id: CAT_1, categoriaPaiId: null, nivel: 1 as const, nome: 'Áudio', slug: 'audio', ordem: 0, totalProdutos: 1, subcategorias: [{ id: SUB_1, categoriaPaiId: CAT_1, nivel: 2 as const, nome: 'Fones', slug: 'fones', ordem: 0, totalProdutos: 1 }] }] };
const img = (id: string, ordem: number, principal: boolean) => ({ id, url: `/imagens/${id}.webp`, arquivo: `${id}.webp`, ordem, principal, larguraPx: 800, alturaPx: 800 });
const prod = (ativo: boolean, imgs: ReturnType<typeof img>[], slug = 'fone-pro') => ({ id: PROD_1, nome: 'Fone Pro', slug, marca: 'Volt', descricao: 'Som HD', categoriaId: CAT_1, categoriaNome: 'Áudio', subcategoriaId: SUB_1, subcategoriaNome: 'Fones', precoCentavos: 29900, promocaoVigente: null, pesoGramas: 250, estoque: 3, estoqueMinimo: 5, abaixoEstoqueMinimo: true, garantiaContratualMeses: 12, ativo, notaMedia: null, totalAvaliacoes: 0, imagens: imgs, especificacoes: [{ nome: 'Conexão', valor: 'USB-C', ordem: 0 }], criadoEm: '2026-01-01T00:00:00Z', atualizadoEm: '2026-01-01T00:00:00Z' });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Admin Produto Detalhe: actions e página /admin/produtos/[id] (M4-10)', () => {
  it('atualizarProdutoAdmin valida, envia PATCH, revalida catalogo + produto:<slug> e trata erros', async () => {
    expect((await atualizarProdutoAdmin('invalido', { nome: 'Novo' })).ok).toBe(false);
    expect((await atualizarProdutoAdmin(PROD_1, {})).ok).toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson(prod(true, [img(IMG_1, 1, true)], 'fone-pro-v2'))).mockResolvedValueOnce(resJson({ codigo: 'HIERARQUIA_CATEGORIA_INVALIDA', title: '422', detail: 'Inválida' }, 422)).mockResolvedValueOnce(resJson({ codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Sumiu' }, 404));
    expect(await atualizarProdutoAdmin(PROD_1, { nome: 'Fone Pro V2', precoCentavos: 34900, garantiaContratualMeses: 0 }, 'fone-pro')).toEqual({ ok: true, mensagem: 'Produto atualizado com sucesso.' });
    expect([mocks.fetch.mock.calls[0]![0], mocks.fetch.mock.calls[0]![1].method]).toEqual([`http://api.test/v1/admin/produtos/${PROD_1}`, 'PATCH']);
    expect(JSON.parse(mocks.fetch.mock.calls[0]![1].body)).toEqual({ nome: 'Fone Pro V2', precoCentavos: 34900, garantiaContratualMeses: null });
    expect(mocks.updateTag).toHaveBeenCalledWith('catalogo'); expect(mocks.updateTag).toHaveBeenCalledWith('produto:fone-pro-v2'); expect(mocks.updateTag).toHaveBeenCalledWith('produto:fone-pro');
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/produtos/${PROD_1}`); expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/produtos');
    expect(await atualizarProdutoAdmin(PROD_1, { categoriaId: CAT_1 })).toEqual({ ok: false, errors: { categoriaId: ['Selecione uma subcategoria de nível 2 válida.'] } });
    expect((await atualizarProdutoAdmin(PROD_1, { nome: 'Outro' })).ok).toBe(false);
  });

  it('reordenarImagensProdutoAdmin e removerImagemProdutoAdmin revalidam e bloqueiam última imagem de ativo (RN-CAT-05)', async () => {
    expect((await reordenarImagensProdutoAdmin(PROD_1, { imagens: [{ imagemId: IMG_1, ordem: 1, principal: false }] })).ok).toBe(false);
    expect((await removerImagemProdutoAdmin(PROD_1, 'invalido')).ok).toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [img(IMG_2, 1, true), img(IMG_1, 2, false)] })).mockResolvedValueOnce(resJson({ codigo: 'ULTIMA_IMAGEM_PRODUTO_ATIVO', title: '409', detail: 'Última imagem' }, 409)).mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await reordenarImagensProdutoAdmin(PROD_1, { imagens: [{ imagemId: IMG_2, ordem: 1, principal: true }, { imagemId: IMG_1, ordem: 2, principal: false }] }, 'fone-pro')).toEqual({ ok: true });
    expect([mocks.fetch.mock.calls[0]![0], mocks.fetch.mock.calls[0]![1].method]).toEqual([`http://api.test/v1/admin/produtos/${PROD_1}/imagens`, 'PATCH']);
    expect(mocks.updateTag).toHaveBeenCalledWith('catalogo'); expect(mocks.updateTag).toHaveBeenCalledWith('produto:fone-pro'); expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/produtos/${PROD_1}`);
    vi.clearAllMocks();
    expect(await removerImagemProdutoAdmin(PROD_1, IMG_1, 'fone-pro')).toEqual({ ok: false, codigo: 'ULTIMA_IMAGEM_PRODUTO_ATIVO', erro: 'Desative o produto antes de remover a última imagem.' });
    expect(mocks.updateTag).not.toHaveBeenCalled();
    expect(await removerImagemProdutoAdmin(PROD_1, IMG_2, 'fone-pro')).toEqual({ ok: true });
    expect([mocks.fetch.mock.calls[1]![0], mocks.fetch.mock.calls[1]![1].method]).toEqual([`http://api.test/v1/admin/produtos/${PROD_1}/imagens/${IMG_2}`, 'DELETE']);
    expect(mocks.updateTag).toHaveBeenCalledWith('catalogo'); expect(mocks.updateTag).toHaveBeenCalledWith('produto:fone-pro'); expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/produtos/${PROD_1}`);
  });

  it('DetalheProdutoAdminPage chama notFound para UUID inválido e integra FormProduto, Galeria, links e ativação', async () => {
    mocks.fetch.mockResolvedValueOnce(resJson(adminConta));
    await expect(DetalheProdutoAdminPage({ params: Promise.resolve({ id: 'nao-uuid' }) })).rejects.toThrow('NOT_FOUND');
    expect(mocks.notFound).toHaveBeenCalledTimes(1); expect(mocks.fetch).toHaveBeenCalledTimes(1);

    const u = userEvent.setup();
    mocks.fetch.mockResolvedValueOnce(resJson(adminConta)).mockResolvedValueOnce(resJson(prod(true, [img(IMG_1, 1, true), img(IMG_2, 2, false)]))).mockResolvedValueOnce(resJson(cats)).mockResolvedValueOnce(resJson(prod(true, [img(IMG_1, 1, true), img(IMG_2, 2, false)]))).mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(await DetalheProdutoAdminPage({ params: Promise.resolve({ id: PROD_1 }) }));
    expect(screen.getByRole('heading', { level: 1, name: 'Fone Pro' })).toBeInTheDocument();
    expect(screen.getByText('Ativo')).toBeInTheDocument(); expect(screen.getByText('Estoque baixo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Estoque' })).toHaveAttribute('href', `/admin/produtos/${PROD_1}/estoque`);
    expect(screen.getByRole('link', { name: 'Promoções' })).toHaveAttribute('href', `/admin/produtos/${PROD_1}/promocoes`);
    expect(screen.getByRole('button', { name: 'Desativar produto' })).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Produto atualizado com sucesso.'));
    await u.click(screen.getByRole('button', { name: 'Remover imagem 2' }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));

    cleanup();
    mocks.fetch.mockResolvedValueOnce(resJson(adminConta)).mockResolvedValueOnce(resJson(prod(false, []))).mockResolvedValueOnce(resJson(cats));
    render(await DetalheProdutoAdminPage({ params: Promise.resolve({ id: PROD_1 }), searchParams: Promise.resolve({ erro: 'sem-imagem' }) }));
    expect(screen.getByRole('alert')).toHaveTextContent('Envie pelo menos uma imagem antes de ativar este produto.');
    expect(screen.getByRole('link', { name: 'Ir para a galeria' })).toHaveAttribute('href', '#galeria-imagens');
    expect(screen.getByRole('button', { name: 'Ativar produto' })).toBeInTheDocument();
  });
});
