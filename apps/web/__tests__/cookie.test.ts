import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apagarCookie,
  apagarSessao,
  gravarCookie,
  gravarSessao,
  lerCookie,
  lerSessao,
  nomesCookies,
  opcoesCookie,
} from '@/lib/cookie';

afterEach(() => vi.unstubAllEnvs());
describe('cookies do BFF', () => {
  it.each([
    ['production', 'https://loja.exemplo.test', '__Host-', true],
    ['production', 'http://localhost:3000', '__Host-', true],
    ['development', 'https://localhost:3000', '__Host-', true],
    ['development', undefined, '__Host-', true],
    ['development', 'http://localhost:3000', 'dev_', false],
    ['test', 'http://127.0.0.1:3000', 'dev_', false],
  ])('usa o prefixo e Secure corretos em %s com %s', (nodeEnv, base, prefixo, secure) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('APP_BASE_URL', base);
    expect(nomesCookies()).toEqual({
      acesso: `${prefixo}acesso`,
      renovacao: `${prefixo}renovacao`,
      carrinho: `${prefixo}carrinho`,
    });
    const opcoesAcesso = opcoesCookie('acesso');
    expect(opcoesAcesso).toEqual({
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 900,
    });
    expect('domain' in opcoesAcesso).toBe(false);
    expect(opcoesCookie('renovacao').maxAge).toBe(604800);
    expect(opcoesCookie('carrinho').maxAge).toBe(2592000);
  });
  it('grava, lê e limpa sessão com os mesmos atributos, preservando carrinho', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const dados = new Map<string, string>();
    const store = {
      get: (nome: string) => (dados.has(nome) ? { value: dados.get(nome)! } : undefined),
      set: vi.fn((nome: string, valor: string) => {
        dados.set(nome, valor);
      }),
    };
    gravarSessao(store, { accessToken: 'a', refreshToken: 'r' });
    gravarCookie(store, 'carrinho', 'c');
    expect(lerSessao(store)).toEqual({ accessToken: 'a', refreshToken: 'r' });
    apagarSessao(store);
    expect(store.set).toHaveBeenCalledWith('__Host-acesso', '', {
      ...opcoesCookie('acesso'),
      maxAge: 0,
    });
    expect(store.set).toHaveBeenCalledWith('__Host-renovacao', '', {
      ...opcoesCookie('renovacao'),
      maxAge: 0,
    });
    expect(dados.get('__Host-carrinho')).toBe('c');
  });
  it('aplica prefixo dev_ em HTTP local sem Secure e remove cookie individualmente', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
    const dados = new Map<string, string>();
    const store = {
      get: (nome: string) => (dados.has(nome) ? { value: dados.get(nome)! } : undefined),
      set: vi.fn((nome: string, valor: string) => {
        dados.set(nome, valor);
      }),
    };
    expect(lerSessao(store)).toEqual({ accessToken: undefined, refreshToken: undefined });
    gravarSessao(store, { accessToken: 'tok-a', refreshToken: 'tok-r' });
    expect(lerCookie(store, 'acesso')).toBe('tok-a');
    apagarCookie(store, 'acesso');
    expect(store.set).toHaveBeenLastCalledWith('dev_acesso', '', {
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  });
});
