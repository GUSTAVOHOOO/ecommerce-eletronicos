import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: mocks.redirect }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
import AdminCategoriasPage from '@/app/(admin)/admin/categorias/page';
import { atualizarCategoriaAdmin, criarCategoriaAdmin, excluirCategoriaAdmin } from '@/app/(admin)/admin/categorias/actions';
import { GestorCategorias } from '@/components/admin/GestorCategorias';
import type { CategoriaAdminSaida } from '@/lib/admin-catalogo';

const [C1, S1, S2, U1] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174003', '123e4567-e89b-42d3-a456-426614174099'];
const cat = (o: Partial<CategoriaAdminSaida> = {}): CategoriaAdminSaida => ({ id: C1, categoriaPaiId: null, nivel: 1, nome: 'Informática', slug: 'informatica', ordem: 0, totalProdutos: 0, subcategorias: [], ...o });
const ARVORE: CategoriaAdminSaida[] = [cat({ subcategorias: [{ id: S1, categoriaPaiId: C1, nivel: 2, nome: 'Notebooks', slug: 'notebooks', ordem: 1, totalProdutos: 3 }] })];
const resJson = (b: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(b), { status, headers: status === 204 ? undefined : { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Painel /admin/categorias (M4-06)', () => {
  it('Server Actions validam entrada, revalidam categorias e tratam duplicata D-65, 3º nível e exclusão bloqueada', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    const nova = cat({ id: S2, categoriaPaiId: C1, nivel: 2, nome: 'Monitores', slug: 'monitores', ordem: 2 });
    mocks.fetch.mockResolvedValueOnce(resJson(nova, 201)).mockResolvedValueOnce(resJson({ codigo: 'CATEGORIA_DUPLICADA', title: '409', detail: 'Duplicada' }, 409)).mockResolvedValueOnce(resJson({ codigo: 'HIERARQUIA_CATEGORIA_INVALIDA', title: '422', detail: '3o nivel' }, 422)).mockResolvedValueOnce(resJson({ ...nova, nome: 'Monitores 4K', ordem: 1 })).mockResolvedValueOnce(resJson({ codigo: 'CATEGORIA_NAO_VAZIA', title: '409', detail: 'Não vazia', totalSubcategorias: 1, totalProdutos: 3 }, 409)).mockResolvedValueOnce(resJson(null, 204));
    expect(await criarCategoriaAdmin({ nome: 'Monitores', categoriaPaiId: C1, ordem: 2 })).toEqual({ ok: true, categoria: nova });
    expect(mocks.updateTag).toHaveBeenCalledWith('categorias'); expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/categorias');
    const dup = await criarCategoriaAdmin({ nome: 'monitors', categoriaPaiId: C1, ordem: 0 }), niv = await criarCategoriaAdmin({ nome: 'Sub', categoriaPaiId: S1, ordem: 0 });
    expect(!dup.ok && dup.errors?.nome?.[0]).toMatch(/já existe/i); expect(!niv.ok && niv.errors?.categoriaPaiId?.[0]).toMatch(/2 níveis/i);
    expect((await atualizarCategoriaAdmin(S2, { nome: 'Monitores 4K', ordem: 1 })).ok).toBe(true);
    const bloq = await excluirCategoriaAdmin(C1);
    expect(bloq).toMatchObject({ ok: false, bloqueioExclusao: { totalSubcategorias: 1, totalProdutos: 3 } });
    expect(!bloq.ok && bloq.erro).toMatch(/1 subcategoria.*3 produto.*desativados/i);
    expect(mocks.updateTag).toHaveBeenCalledTimes(2); expect(await excluirCategoriaAdmin(S2)).toEqual({ ok: true }); expect(mocks.updateTag).toHaveBeenCalledTimes(3);
  });
  it('AdminCategoriasPage exige ADMINISTRADOR e renderiza árvore inicial', async () => {
    await expect(AdminCategoriasPage()).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Fcategorias');
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: U1, papel: 'CLIENTE', nome: 'Ana', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' }));
    await expect(AdminCategoriasPage()).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: U1, papel: 'ADMINISTRADOR', nome: 'Adm', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' })).mockResolvedValueOnce(resJson({ itens: ARVORE }));
    render(await AdminCategoriasPage());
    expect(screen.getByRole('heading', { name: 'Categorias e Subcategorias' })).toBeInTheDocument();
    expect(screen.getByText('Notebooks')).toBeInTheDocument();
  });
  it('GestorCategorias impede 3º nível, exibe erro de duplicata e alerta ao bloquear exclusão com filhas/produtos', async () => {
    const u = userEvent.setup(); mocks.jar.set('__Host-acesso', 'jwt-adm');
    render(<GestorCategorias categoriasIniciais={ARVORE} />);
    const arvore = screen.getByRole('list', { name: 'Lista de categorias' });
    expect(within(screen.getByLabelText('Categoria pai (opcional)')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Nenhuma (Categoria nível 1)', 'Informática']);
    expect(within(screen.getByText('Notebooks').closest('li')!).queryByRole('button', { name: /Subcategoria/i })).toBeNull();
    mocks.fetch.mockResolvedValueOnce(resJson({ codigo: 'CATEGORIA_DUPLICADA', title: '409', detail: 'Duplicada' }, 409));
    await u.type(screen.getByLabelText('Nome'), 'informática'); await u.click(screen.getByRole('button', { name: 'Criar categoria' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/já existe/i);
    mocks.fetch.mockResolvedValueOnce(resJson({ codigo: 'CATEGORIA_NAO_VAZIA', title: '409', detail: 'Não vazia', totalSubcategorias: 1, totalProdutos: 3 }, 409));
    await u.click(screen.getByRole('button', { name: 'Excluir Informática' })); await u.click(screen.getByRole('button', { name: 'Confirmar exclusão de Informática' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/1 subcategoria.*3 produto.*desativados/i);
    mocks.fetch.mockResolvedValueOnce(resJson(cat({ id: S2, nome: 'Periféricos', slug: 'perifericos', ordem: 1 }), 201));
    await u.clear(screen.getByLabelText('Nome')); await u.type(screen.getByLabelText('Nome'), 'Periféricos'); await u.click(screen.getByRole('button', { name: 'Criar categoria' }));
    expect(within(arvore).getByText('Periféricos')).toBeInTheDocument();
    mocks.fetch.mockResolvedValueOnce(resJson(cat({ id: S2, nome: 'Periféricos Pro', slug: 'perifericos-pro', ordem: 5 })));
    await u.click(screen.getByRole('button', { name: 'Editar Periféricos' }));
    await u.clear(screen.getByLabelText('Nome', { selector: '#cat-edit-nome' })); await u.type(screen.getByLabelText('Nome', { selector: '#cat-edit-nome' }), 'Periféricos Pro');
    await u.click(screen.getByRole('button', { name: 'Salvar' })); expect(within(arvore).getByText('Periféricos Pro')).toBeInTheDocument();
    mocks.fetch.mockResolvedValueOnce(resJson(null, 204));
    await u.click(screen.getByRole('button', { name: 'Excluir Periféricos Pro' })); await u.click(screen.getByRole('button', { name: 'Confirmar exclusão de Periféricos Pro' }));
    expect(within(arvore).queryByText('Periféricos Pro')).toBeNull();
  });
});
