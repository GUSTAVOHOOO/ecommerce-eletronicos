import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(), set: vi.fn(), headers: vi.fn(), fetch: vi.fn(),
  redirect: vi.fn((url: string): never => { throw new Error(`REDIRECT:${url}`); }),
}));
vi.mock('@/lib/env', () => ({
  obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo-proxy', BFF_TRUST_INGRESS_CLIENT_IP: false }),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (nome: string) => (mocks.jar.has(nome) ? { value: mocks.jar.get(nome)! } : undefined),
    set: (nome: string, valor: string, opcoes: unknown) => {
      mocks.set(nome, valor, opcoes);
      if (valor) mocks.jar.set(nome, valor); else mocks.jar.delete(nome);
    },
  }),
  headers: mocks.headers,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
import { apagarCookieCarrinho, gravarCookieCarrinho, lerCookieCarrinho, obterCarrinho } from '@/lib/carrinho';

const UUID = '123e4567-e89b-42d3-a456-426614174000';
const cliente = { id: UUID, papel: 'CLIENTE', nome: 'Ana', email: 'ana@example.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const carrinhoApi = {
  id: UUID, tokenVisitante: UUID, subtotalCentavos: 19900, descontoCupomCentavos: 1000, cupomAplicado: 'VOLT10', totalEstimadoCentavos: 18900,
  freteSimulado: { cep: '01310100', regiaoFreteDigito: '0', pesoTotalGramas: 500, valorCentavos: 0, freteGratis: true, prazoEntregaDiasUteis: 2, faltaParaFreteGratisCentavos: 0 },
  itens: [{ produtoId: UUID, produtoNome: 'Teclado', produtoSlug: 'teclado', imagemPrincipalUrl: null, quantidade: 1, precoAnteriorCentavos: 20900, precoAtualCentavos: 19900, precoAlterado: true, subtotalCentavos: 19900, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }],
  avisos: [{ tipo: 'PRECO_ALTERADO', produtoId: UUID, mensagem: 'Preço atualizado.' }],
};
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => {
  vi.clearAllMocks(); mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers());
  vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('BFF do carrinho', () => {
  it('retorna carrinho vazio sem chamar a API para visitante sem cookie', async () => {
    expect(await obterCarrinho({ cupomCodigo: 'VOLT10', cep: '01310-100' })).toEqual({
      id: null, tokenVisitante: null, itens: [], subtotalCentavos: 0, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null, totalEstimadoCentavos: 0, avisos: [],
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('envia X-Carrinho-Id sem Authorization para visitante com cookie (__Host- e dev_)', async () => {
    mocks.jar.set('__Host-carrinho', 'tok-vis-1');
    mocks.fetch.mockResolvedValueOnce(jsonRes(carrinhoApi));
    expect(await obterCarrinho({ cupomCodigo: ' VOLT10 ', cep: '01310-100' })).toEqual(carrinhoApi);
    const [url, init] = mocks.fetch.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/carrinho?cupomCodigo=VOLT10&cep=01310100');
    expect(init.cache).toBe('no-store');
    expect(init.headers.get('x-carrinho-id')).toBe('tok-vis-1');
    expect(init.headers.has('authorization')).toBe(false);

    vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
    mocks.jar.set('dev_carrinho', 'tok-dev');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ ...carrinhoApi, freteSimulado: null, cupomAplicado: null }));
    await obterCarrinho({ cep: 'invalido' });
    expect(mocks.fetch.mock.calls[1]![0]).toBe('http://api.test/v1/carrinho');
    expect(mocks.fetch.mock.calls[1]![1].headers.get('x-carrinho-id')).toBe('tok-dev');
  });
  it('prioriza Bearer para cliente autenticado sem enviar X-Carrinho-Id e isola não-cliente', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cliente'); mocks.jar.set('__Host-carrinho', 'tok-stale');
    mocks.fetch.mockResolvedValueOnce(jsonRes(cliente)).mockResolvedValueOnce(jsonRes({ ...carrinhoApi, tokenVisitante: null }));
    expect((await obterCarrinho({ retorno: '/carrinho' })).id).toBe(UUID);
    const [url, init] = mocks.fetch.mock.calls[1]!;
    expect(url).toBe('http://api.test/v1/carrinho');
    expect(init.cache).toBe('no-store');
    expect(init.headers.get('authorization')).toBe('Bearer jwt-cliente');
    expect(init.headers.has('x-carrinho-id')).toBe(false);
    mocks.fetch.mockResolvedValueOnce(jsonRes({ ...cliente, papel: 'ADMINISTRADOR' }));
    expect((await obterCarrinho()).itens).toEqual([]);
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
  });
  it('grava cookie HttpOnly quando API cria carrinho, respeita dev_/prod e apaga na união', async () => {
    expect(await gravarCookieCarrinho(carrinhoApi)).toBe(true);
    expect(mocks.set).toHaveBeenCalledWith('__Host-carrinho', UUID, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 2592000 });
    expect(await lerCookieCarrinho()).toBe(UUID);
    expect(await gravarCookieCarrinho({ tokenVisitante: null })).toBe(false);
    await apagarCookieCarrinho();
    expect(mocks.set).toHaveBeenLastCalledWith('__Host-carrinho', '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
    expect(await lerCookieCarrinho()).toBeUndefined();
    vi.stubEnv('NODE_ENV', 'development'); vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
    expect(await gravarCookieCarrinho('tok-novo')).toBe(true);
    expect(mocks.set).toHaveBeenLastCalledWith('dev_carrinho', 'tok-novo', { httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 2592000 });
  });
  it('valida contrato Zod, propaga 422 de cupom e redireciona 401 sem vazar token', async () => {
    mocks.jar.set('__Host-carrinho', 'tok-vis');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ id: 'invalido' }));
    await expect(obterCarrinho()).rejects.toThrow();
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'CUPOM_INVALIDO', title: 'Inválido', detail: 'Expirado' }, 422));
    await expect(obterCarrinho({ cupomCodigo: 'EXP' })).rejects.toBeInstanceOf(ApiError);
    const tokenSecreto = 'jwt-segredo-nao-vazar';
    mocks.jar.set('__Host-acesso', tokenSecreto);
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'SESSAO_REVOGADA', title: '401', detail: 'Revogada' }, 401));
    await expect(obterCarrinho({ retorno: '/carrinho' })).rejects.toThrow('REDIRECT:/sessao-expirada?retorno=%2Fcarrinho');
    expect(mocks.redirect.mock.lastCall?.[0]).not.toContain(tokenSecreto);
  });
});
