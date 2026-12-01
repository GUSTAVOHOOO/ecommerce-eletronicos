import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => {
  let cacheRender = new WeakMap<object, unknown>();
  let chamadasCache = 0;
  const cache = <T extends (...args: never[]) => unknown>(fn: T): T => {
    chamadasCache += 1;
    return ((...args: Parameters<T>) => {
      if (!cacheRender.has(fn)) cacheRender.set(fn, fn(...args));
      return cacheRender.get(fn);
    }) as T;
  };
  return {
    cache,
    chamadasCache: () => chamadasCache,
    limparCacheRender: () => {
      cacheRender = new WeakMap<object, unknown>();
    },
    requisitar: vi.fn(),
    get: vi.fn(),
    headers: vi.fn(),
    redirect: vi.fn((url: string): never => {
      throw new Error(`REDIRECT:${url}`);
    }),
  };
});
vi.mock('react', () => ({ cache: mocks.cache }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: mocks.get }),
  headers: mocks.headers,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
import { ApiError } from '@/lib/api-error';
import { exigirPapel, obterUsuarioOpcional, verificarSessao } from '@/lib/dal';
const usuario = {
  id: '123e4567-e89b-42d3-a456-426614174000',
  papel: 'CLIENTE',
  nome: 'Ana',
  email: 'ana@example.com',
  cpf: null,
  telefone: null,
  emailVerificado: true,
  consentimentoMarketing: false,
  trocaSenhaObrigatoria: false,
  criadoEm: '2026-01-01T00:00:00Z',
};
function erro(status: number, codigo: string) {
  return new ApiError({ status, codigo, title: '', detail: '', correlationId: 'id' });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.limparCacheRender();
  mocks.get.mockReturnValue({ value: 'token' });
  mocks.headers.mockResolvedValue(new Headers());
  mocks.requisitar.mockResolvedValue({ dados: usuario });
});
afterEach(() => vi.unstubAllEnvs());
describe('DAL de autenticação', () => {
  it('consulta conta com no-store e memoiza leitura via cache() apenas na mesma renderização', async () => {
    expect(mocks.chamadasCache()).toBe(1);
    expect(await obterUsuarioOpcional()).toEqual(usuario);
    expect(await verificarSessao()).toEqual(usuario);
    expect(await exigirPapel(['ADMINISTRADOR', 'CLIENTE'])).toEqual(usuario);
    expect(mocks.requisitar).toHaveBeenCalledTimes(1);
    expect(mocks.requisitar).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: '/conta',
        metodo: 'get',
        cache: 'no-store',
        tokenAcesso: 'token',
        cabecalhosEntrada: expect.any(Headers),
      }),
    );

    mocks.limparCacheRender();
    expect(await exigirPapel('CLIENTE')).toEqual(usuario);
    expect(mocks.requisitar).toHaveBeenCalledTimes(2);
  });
  it('lê o cookie com prefixo __Host- em produção/HTTPS e dev_ em HTTP local', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test');
    await verificarSessao();
    expect(mocks.get).toHaveBeenCalledWith('__Host-acesso');

    mocks.limparCacheRender();
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
    await verificarSessao();
    expect(mocks.get).toHaveBeenCalledWith('dev_acesso');
  });
  it('trata ausência de token como visitante', async () => {
    mocks.get.mockReturnValue(undefined);
    expect(await obterUsuarioOpcional()).toBeNull();
    await expect(verificarSessao({ retorno: '//evil.test' })).rejects.toThrow(
      'REDIRECT:/login?retorno=%2F',
    );
    expect(mocks.requisitar).not.toHaveBeenCalled();
  });
  it('encaminha 401 à limpeza de sessão com retorno validado', async () => {
    mocks.requisitar.mockRejectedValue(erro(401, 'SESSAO_REVOGADA'));
    await expect(verificarSessao({ retorno: '/conta?aba=1' })).rejects.toThrow(
      'REDIRECT:/sessao-expirada?retorno=%2Fconta%3Faba%3D1',
    );
    mocks.limparCacheRender();
    await expect(verificarSessao({ retorno: '/pedidos/../conta' })).rejects.toThrow(
      'REDIRECT:/sessao-expirada?retorno=%2F',
    );
    mocks.limparCacheRender();
    await expect(verificarSessao({ retorno: '/\\evil.test' })).rejects.toThrow(
      'REDIRECT:/sessao-expirada?retorno=%2F',
    );
  });
  it('impõe troca de senha e papel, com exceção explícita para a página de troca', async () => {
    mocks.requisitar.mockResolvedValue({ dados: { ...usuario, trocaSenhaObrigatoria: true } });
    await expect(verificarSessao()).rejects.toThrow('REDIRECT:/trocar-senha-obrigatoria');
    await expect(verificarSessao({ permitirTrocaSenhaObrigatoria: true })).resolves.toMatchObject({
      trocaSenhaObrigatoria: true,
    });
    mocks.limparCacheRender();
    mocks.requisitar.mockResolvedValue({
      dados: { ...usuario, papel: 'ADMINISTRADOR', trocaSenhaObrigatoria: true },
    });
    await expect(verificarSessao({ retorno: '/admin/produtos' })).rejects.toThrow(
      'REDIRECT:/trocar-senha-obrigatoria?retorno=%2Fadmin%2Fprodutos',
    );
    await expect(verificarSessao({ retorno: '//evil.test' })).rejects.toThrow(
      'REDIRECT:/trocar-senha-obrigatoria?retorno=%2Fadmin',
    );
    await expect(verificarSessao({ retorno: '/pedidos' })).rejects.toThrow(
      'REDIRECT:/trocar-senha-obrigatoria?retorno=%2Fadmin',
    );
    mocks.limparCacheRender();
    mocks.requisitar.mockResolvedValue({ dados: usuario });
    await expect(exigirPapel('ADMINISTRADOR')).rejects.toThrow('REDIRECT:/acesso-negado');
    await expect(exigirPapel(['ADMINISTRADOR', 'OPERADOR_LOGISTICO'])).rejects.toThrow(
      'REDIRECT:/acesso-negado',
    );
  });
  it('direciona 403 conhecidos, rejeita payload inválido e preserva erros transitórios', async () => {
    mocks.requisitar.mockRejectedValue(erro(403, 'TROCA_SENHA_OBRIGATORIA'));
    await expect(verificarSessao()).rejects.toThrow('REDIRECT:/trocar-senha-obrigatoria');
    mocks.limparCacheRender();
    mocks.requisitar.mockRejectedValue(erro(403, 'EMAIL_NAO_VERIFICADO'));
    await expect(verificarSessao()).rejects.toThrow('REDIRECT:/verificar-email?pendente=1');
    mocks.limparCacheRender();
    mocks.requisitar.mockRejectedValue(erro(403, 'ACESSO_NEGADO'));
    await expect(verificarSessao()).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.limparCacheRender();
    mocks.requisitar.mockResolvedValue({ dados: { id: 'invalido' } });
    await expect(verificarSessao()).rejects.toThrow();
    mocks.limparCacheRender();
    const falha = erro(503, 'ERRO_INTERNO');
    mocks.requisitar.mockRejectedValue(falha);
    await expect(verificarSessao()).rejects.toBe(falha);
  });
});
