import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apagarSessao,
  gravarCookie,
  gravarSessao,
  lerSessao,
  nomesCookies,
  opcoesCookie,
} from '@/lib/cookie';

afterEach(() => vi.unstubAllEnvs());
describe('cookies do BFF', () => {
  it.each([
    ['production', 'http://localhost:3000', '__Host-', true],
    ['development', 'https://localhost:3000', '__Host-', true],
    ['development', 'http://localhost:3000', 'dev_', false],
  ])('usa o prefixo e Secure corretos em %s com %s', (nodeEnv, base, prefixo, secure) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('APP_BASE_URL', base);
    expect(nomesCookies()).toEqual({
      acesso: `${prefixo}acesso`,
      renovacao: `${prefixo}renovacao`,
      carrinho: `${prefixo}carrinho`,
    });
    expect(opcoesCookie('acesso')).toEqual({
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: 900,
    });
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
});
