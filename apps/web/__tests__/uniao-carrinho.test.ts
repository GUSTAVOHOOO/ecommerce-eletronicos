import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(), set: vi.fn(), fetch: vi.fn(), revalidatePath: vi.fn(),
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
  headers: async () => new Headers(),
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
import { cadastrar } from '@/app/(auth)/cadastro/actions';
import { entrar } from '@/app/(auth)/login/actions';
import { mesclarAvisosCarrinho } from '@/components/carrinho/LimparAvisosUniao';
import { apagarAvisosUniaoCarrinho, lerAvisosUniaoCarrinho } from '@/lib/uniao-carrinho';

const UUID = '123e4567-e89b-42d3-a456-426614174000';
const loginValido = { email: 'ana@example.com', senha: 'senha-segura-123' };
const cadastroValido = { nome: 'Ana Silva', cpf: '529.982.247-25', email: 'ana@example.com', telefone: '(11) 99999-8888', senha: 'senha-segura-123' };
const sessao = (papel: 'CLIENTE' | 'ADMINISTRADOR' = 'CLIENTE') => ({
  usuario: { id: UUID, papel, nome: 'Ana Silva', email: 'ana@example.com', cpf: '52998224725', telefone: '11999998888', emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-11-29T20:00:00Z' },
  accessToken: 'jwt-segredo-acesso', accessTokenExpiraEm: '2026-11-29T20:15:00Z', refreshToken: 'refresh-segredo-123456', refreshTokenExpiraEm: '2026-12-06T20:00:00Z',
});
const uniaoResposta = (opts: { avisos?: Array<{ tipo: string; produtoId: string; mensagem: string }>; precoAlterado?: boolean } = {}) => ({
  carrinho: {
    id: UUID, tokenVisitante: null, subtotalCentavos: 19900, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null, totalEstimadoCentavos: 19900, avisos: [],
    itens: [{ produtoId: UUID, produtoNome: 'Teclado', produtoSlug: 'teclado', imagemPrincipalUrl: null, quantidade: 1, precoAnteriorCentavos: 19900, precoAtualCentavos: 19900, precoAlterado: opts.precoAlterado ?? false, subtotalCentavos: 19900, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }],
  },
  avisos: opts.avisos ?? [],
});
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => {
  vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch);
  vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('união de carrinhos no login e cadastro (M2-08 / D-42)', () => {
  it('une no login e cadastro e volta a /carrinho quando há avisos ou item alterado', async () => {
    mocks.jar.set('__Host-carrinho', 'tok-visitante-0001');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao())).mockResolvedValueOnce(jsonRes(uniaoResposta({ avisos: [{ tipo: 'QUANTIDADE_REDUZIDA', produtoId: UUID, mensagem: 'Ajustada.' }] })));
    await expect(entrar(loginValido, '/checkout')).rejects.toThrow('REDIRECT:/carrinho');
    const [url, init] = mocks.fetch.mock.calls[1]!;
    expect(url).toBe('http://api.test/v1/carrinho/uniao');
    expect([init.method, init.cache, init.headers.get('authorization'), init.headers.get('x-carrinho-id')]).toEqual(['POST', 'no-store', 'Bearer jwt-segredo-acesso', 'tok-visitante-0001']);
    expect(mocks.jar.has('__Host-carrinho')).toBe(false);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/carrinho');
    expect(mocks.set).toHaveBeenCalledWith('__Host-avisos_uniao', expect.any(String), expect.objectContaining({ httpOnly: true, maxAge: 60 }));
    const lidos = await lerAvisosUniaoCarrinho();
    expect(lidos).toEqual([{ tipo: 'QUANTIDADE_REDUZIDA', produtoId: UUID, mensagem: 'Ajustada.' }]);
    expect(mesclarAvisosCarrinho(lidos, [{ tipo: 'QUANTIDADE_REDUZIDA', produtoId: UUID, mensagem: 'Dup' }])).toHaveLength(1);
    await apagarAvisosUniaoCarrinho();
    expect(mocks.jar.has('__Host-avisos_uniao')).toBe(false);

    mocks.jar.set('__Host-carrinho', 'tok-visitante-0002');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao(), 201)).mockResolvedValueOnce(jsonRes(uniaoResposta({ precoAlterado: true })));
    await expect(cadastrar(cadastroValido, '/checkout')).rejects.toThrow('REDIRECT:/carrinho');
    expect(mocks.jar.has('__Host-carrinho')).toBe(false);
  });

  it('sem mudança: /checkout vai para /checkout?etapa=endereco e outros retornos seguem iguais', async () => {
    mocks.jar.set('__Host-carrinho', 'tok-visitante-0003');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao())).mockResolvedValueOnce(jsonRes(uniaoResposta()));
    await expect(entrar(loginValido, '/checkout')).rejects.toThrow('REDIRECT:/checkout?etapa=endereco');
    expect(mocks.jar.has('__Host-carrinho')).toBe(false);
    expect(mocks.jar.has('__Host-avisos_uniao')).toBe(false);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/carrinho');

    mocks.jar.set('__Host-carrinho', 'tok-visitante-0004');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao(), 201)).mockResolvedValueOnce(jsonRes(uniaoResposta()));
    await expect(cadastrar(cadastroValido, '/checkout?etapa=identificacao')).rejects.toThrow('REDIRECT:/checkout?etapa=endereco');

    mocks.jar.set('__Host-carrinho', 'tok-visitante-0005');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao())).mockResolvedValueOnce(jsonRes(uniaoResposta()));
    await expect(entrar(loginValido, '/produtos/teclado')).rejects.toThrow('REDIRECT:/produtos/teclado');
  });

  it('mantém fluxo atual sem cookie de visitante e não une para papel interno', async () => {
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao()));
    await expect(entrar(loginValido, '/checkout')).rejects.toThrow('REDIRECT:/checkout');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao(), 201));
    await expect(cadastrar(cadastroValido)).rejects.toThrow('REDIRECT:/conta');
    mocks.jar.set('__Host-carrinho', 'tok-visitante-admin');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao('ADMINISTRADOR')));
    await expect(entrar(loginValido, '/conta')).rejects.toThrow('REDIRECT:/conta');
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('falha da união (500/404/rede) nunca bloqueia login nem vaza tokens no log', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.jar.set('__Host-carrinho', 'tok-visitante-segredo');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao())).mockResolvedValueOnce(jsonRes({ codigo: 'ERRO_INTERNO', title: 'Erro', detail: 'Falha' }, 500));
    await expect(entrar(loginValido, '/checkout')).rejects.toThrow('REDIRECT:/checkout');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao())).mockRejectedValueOnce(new TypeError('rede'));
    await expect(entrar(loginValido, '/conta')).rejects.toThrow('REDIRECT:/conta');
    expect(JSON.stringify(errSpy.mock.calls)).not.toMatch(/jwt-segredo-acesso|tok-visitante-segredo/);

    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao(), 201)).mockResolvedValueOnce(jsonRes({ codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Expirado' }, 404));
    await expect(cadastrar(cadastroValido, '/conta')).rejects.toThrow('REDIRECT:/conta');
    expect(mocks.jar.has('__Host-carrinho')).toBe(false);
  });

  it('rejeita retorno externo mesmo com carrinho de visitante (anti open-redirect)', async () => {
    mocks.jar.set('__Host-carrinho', 'tok-visitante-ext');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao())).mockResolvedValueOnce(jsonRes(uniaoResposta()));
    await expect(entrar(loginValido, 'https://evil.test/checkout')).rejects.toThrow('REDIRECT:/conta');
    mocks.jar.set('__Host-carrinho', 'tok-visitante-ext2');
    mocks.fetch.mockResolvedValueOnce(jsonRes(sessao(), 201)).mockResolvedValueOnce(jsonRes(uniaoResposta()));
    await expect(cadastrar(cadastroValido, '//evil.test/checkout')).rejects.toThrow('REDIRECT:/conta');
  });
});
