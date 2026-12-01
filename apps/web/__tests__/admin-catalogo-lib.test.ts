import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ESTOQUE_MINIMO_PADRAO, MAX_BYTES_IMAGEM, MAX_IMAGENS_PRODUTO, MIMES_IMAGEM_PERMITIDOS,
  arquivoImagemProdutoSchema, atualizarCategoriaAdminSchema, atualizarProdutoAdminSchema,
  criarCategoriaAdminSchema, criarProdutoAdminSchema, reordenarImagensProdutoSchema,
} from '@/lib/schemas/admin-catalogo';

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(), headers: vi.fn(), fetch: vi.fn(),
  notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }),
  redirect: vi.fn((url: string): never => { throw new Error(`REDIRECT:${url}`); }),
}));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo-proxy', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: mocks.headers }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
import { detalharProdutoAdmin, listarCategoriasAdmin, listarProdutosAdmin } from '@/lib/admin-catalogo';

const UUID = '123e4567-e89b-42d3-a456-426614174000', UUID2 = '223e4567-e89b-42d3-a456-426614174000';
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const arq = (bytes: number, type: string, nome = 'foto.webp') => new File([new Uint8Array(bytes)], nome, { type });
const produtoApi = {
  id: UUID, nome: 'Fone Pro', slug: 'fone-pro', marca: 'Volt', descricao: 'Som HD',
  categoriaId: UUID, categoriaNome: 'Áudio', subcategoriaId: UUID2, subcategoriaNome: 'Fones',
  precoCentavos: 29900, promocaoVigente: null, pesoGramas: 250, estoque: 3, estoqueMinimo: 5, abaixoEstoqueMinimo: true,
  garantiaContratualMeses: 12, ativo: true, notaMedia: 4.8, totalAvaliacoes: 10,
  imagens: [{ id: UUID, url: `/imagens/${UUID}.webp`, arquivo: `${UUID}.webp`, ordem: 1, principal: true, larguraPx: 800, alturaPx: 800 }],
  especificacoes: [{ nome: 'Conexão', valor: 'Bluetooth 5.3', ordem: 0 }], criadoEm: '2026-01-01T00:00:00Z', atualizadoEm: '2026-01-02T00:00:00Z',
};

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers()); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Schemas de catálogo admin', () => {
  it('valida criação e atualização de categoria', () => {
    expect(criarCategoriaAdminSchema.parse({ nome: '  Áudio  ', categoriaPaiId: '' })).toEqual({ nome: 'Áudio', categoriaPaiId: null, ordem: 0 });
    expect(criarCategoriaAdminSchema.parse({ nome: 'Fones', categoriaPaiId: UUID, ordem: 2 })).toEqual({ nome: 'Fones', categoriaPaiId: UUID, ordem: 2 });
    for (const inv of [{ nome: 'A' }, { nome: 'Áudio', categoriaPaiId: 'invalido' }, { nome: 'Áudio', ordem: -1 }]) expect(criarCategoriaAdminSchema.safeParse(inv).success).toBe(false);
    expect(atualizarCategoriaAdminSchema.parse({ ordem: 3 })).toEqual({ ordem: 3 });
    expect(atualizarCategoriaAdminSchema.safeParse({}).success).toBe(false);
  });
  it('valida produto e reordenação de imagens', () => {
    const base = { nome: 'Fone Pro', marca: 'Volt', descricao: 'Som HD', precoCentavos: 29900, categoriaId: UUID, pesoGramas: 250 };
    expect(criarProdutoAdminSchema.parse({ ...base, garantiaContratualMeses: 0 })).toMatchObject({ estoqueMinimo: ESTOQUE_MINIMO_PADRAO, garantiaContratualMeses: null, especificacoes: [] });
    expect(criarProdutoAdminSchema.parse({ ...base, garantiaContratualMeses: 12, especificacoes: [{ nome: 'Cor', valor: 'Preto' }] })).toMatchObject({ garantiaContratualMeses: 12, especificacoes: [{ nome: 'Cor', valor: 'Preto', ordem: 0 }] });
    for (const inv of [{ ...base, precoCentavos: 0 }, { ...base, precoCentavos: 10.5 }, { ...base, pesoGramas: 0 }, { ...base, categoriaId: 'x' }, { ...base, estoqueMinimo: -1 }, { ...base, garantiaContratualMeses: -1 }, { ...base, garantiaContratualMeses: 121 }]) expect(criarProdutoAdminSchema.safeParse(inv).success).toBe(false);
    expect(atualizarProdutoAdminSchema.parse({ precoCentavos: 19900 })).toEqual({ precoCentavos: 19900 });
    expect(atualizarProdutoAdminSchema.safeParse({}).success).toBe(false);
    expect(reordenarImagensProdutoSchema.safeParse({ imagens: [{ imagemId: UUID, ordem: 1, principal: true }, { imagemId: UUID2, ordem: 2, principal: false }] }).success).toBe(true);
    for (const inv of [[], [{ imagemId: UUID, ordem: 1, principal: false }], [{ imagemId: UUID, ordem: 1, principal: true }, { imagemId: UUID, ordem: 2, principal: false }], [{ imagemId: UUID, ordem: 1, principal: true }, { imagemId: UUID2, ordem: 1, principal: false }]]) expect(reordenarImagensProdutoSchema.safeParse({ imagens: inv }).success).toBe(false);
  });
  it('valida z.file() para JPEG/PNG/WebP até 5 MB e rejeita SVG, vazio e > 5 MB', () => {
    expect({ MAX_BYTES_IMAGEM, MAX_IMAGENS_PRODUTO, MIMES_IMAGEM_PERMITIDOS }).toEqual({ MAX_BYTES_IMAGEM: 5_242_880, MAX_IMAGENS_PRODUTO: 8, MIMES_IMAGEM_PERMITIDOS: ['image/jpeg', 'image/png', 'image/webp'] });
    for (const mime of MIMES_IMAGEM_PERMITIDOS) expect(arquivoImagemProdutoSchema.safeParse(arq(1024, mime)).success).toBe(true);
    expect(arquivoImagemProdutoSchema.safeParse(arq(MAX_BYTES_IMAGEM, 'image/webp')).success).toBe(true);
    for (const inv of [arq(100, 'image/svg+xml', 'x.svg'), arq(0, 'image/png', 'vazio.png'), arq(MAX_BYTES_IMAGEM + 1, 'image/jpeg', 'grande.jpg')]) expect(arquivoImagemProdutoSchema.safeParse(inv).success).toBe(false);
  });
});

describe('Leituras BFF de catálogo admin', () => {
  it('lista categorias e produtos com filtros, cache no-store e Bearer', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-admin');
    const cats = { itens: [{ id: UUID, categoriaPaiId: null, nivel: 1, nome: 'Áudio', slug: 'audio', ordem: 0, totalProdutos: 1, subcategorias: [{ id: UUID2, categoriaPaiId: UUID, nivel: 2, nome: 'Fones', slug: 'fones', ordem: 0, totalProdutos: 1 }] }] };
    mocks.fetch.mockResolvedValueOnce(jsonRes(cats)).mockResolvedValueOnce(jsonRes({ itens: [produtoApi], page: 2, size: 20, total: 1 })).mockResolvedValueOnce(jsonRes({ itens: [], page: 1, size: 20, total: 0 }));
    expect(await listarCategoriasAdmin()).toEqual(cats);
    expect(mocks.fetch.mock.calls[0]![0]).toBe('http://api.test/v1/admin/categorias');
    expect(mocks.fetch.mock.calls[0]![1].cache).toBe('no-store');
    expect(mocks.fetch.mock.calls[0]![1].headers.get('authorization')).toBe('Bearer jwt-admin');
    expect((await listarProdutosAdmin({ q: ' fone ', categoriaId: UUID2, ativo: true, abaixoEstoqueMinimo: true, page: 2, size: 20 })).itens).toHaveLength(1);
    expect(mocks.fetch.mock.calls[1]![0]).toBe(`http://api.test/v1/admin/produtos?busca=fone&categoriaId=${UUID2}&ativo=true&abaixoEstoqueMinimo=true&page=2&size=20`);
    await listarProdutosAdmin({ categoriaId: 'invalido', page: 0, size: 99 });
    expect(mocks.fetch.mock.calls[2]![0]).toBe('http://api.test/v1/admin/produtos?page=1');
  });
  it('detalha produto com UUID válido, chama notFound() em UUID inválido e trata 401/403/404', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-admin');
    mocks.fetch.mockResolvedValueOnce(jsonRes(produtoApi));
    expect((await detalharProdutoAdmin(UUID)).id).toBe(UUID);
    expect(mocks.fetch.mock.calls[0]![0]).toBe(`http://api.test/v1/admin/produtos/${UUID}`);
    await expect(detalharProdutoAdmin('nao-e-uuid')).rejects.toThrow('NOT_FOUND');
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'NAO_AUTENTICADO', title: '401', detail: 'Sessão' }, 401));
    await expect(listarCategoriasAdmin('/admin/categorias')).rejects.toThrow('REDIRECT:/sessao-expirada?retorno=%2Fadmin%2Fcategorias');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'ACESSO_NEGADO', title: '403', detail: 'Negado' }, 403));
    await expect(detalharProdutoAdmin(UUID)).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'NAO_ENCONTRADO', title: '404', detail: 'Não encontrado' }, 404));
    await expect(detalharProdutoAdmin(UUID)).rejects.toThrow('NOT_FOUND');
  });
});
