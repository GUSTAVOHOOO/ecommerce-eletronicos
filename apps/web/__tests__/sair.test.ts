import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  headers: vi.fn(),
  redirect: vi.fn(),
  renovar: vi.fn(),
  encerrar: vi.fn(),
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies, headers: mocks.headers }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/auth', () => ({ renovarSessao: mocks.renovar, encerrarSessao: mocks.encerrar }));
import { nomesCookies } from '@/lib/cookie';
import { sair } from '@/lib/sair';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('APP_BASE_URL', 'https://loja.example');
});

it('renova com apenas refresh para revogar o novo par e sempre limpa a sessão', async () => {
  const nomes = nomesCookies();
  const store = {
    get: (nome: string) => (nome === nomes.renovacao ? { value: 'refresh' } : undefined),
    set: vi.fn(),
  };
  const entrada = new Headers();
  mocks.cookies.mockResolvedValue(store);
  mocks.headers.mockResolvedValue(entrada);
  mocks.renovar.mockResolvedValue({ accessToken: 'novo-acesso', refreshToken: 'novo-refresh' });
  mocks.encerrar.mockRejectedValue(new Error('API indisponível'));
  await sair();
  expect(mocks.encerrar).toHaveBeenCalledWith('novo-refresh', 'novo-acesso', entrada);
  expect(store.set).toHaveBeenCalledWith(
    nomes.acesso,
    '',
    expect.objectContaining({ maxAge: 0, path: '/' }),
  );
  expect(store.set).toHaveBeenCalledWith(
    nomes.renovacao,
    '',
    expect.objectContaining({ maxAge: 0, path: '/' }),
  );
  expect(mocks.redirect).toHaveBeenCalledWith('/');
});
