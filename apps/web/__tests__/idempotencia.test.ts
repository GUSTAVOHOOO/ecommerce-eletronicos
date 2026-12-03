import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpcoesCookie } from '@/lib/cookie';
import {
  TTL_IDEMPOTENCIA_SEGUNDOS, descartarChave, lerChaveIdempotencia,
  nomeCookieIdempotencia, obterOuCriarChave, opcoesCookieIdempotencia,
} from '@/lib/idempotencia';

const estado = vi.hoisted(() => ({
  cookieSecret: 'segredo-cookie-idempotencia-teste-0123456789abcdef',
  dados: new Map<string, string>(),
}));
const storePadrao = vi.hoisted(() => ({
  get: (nome: string) => (estado.dados.has(nome) ? { value: estado.dados.get(nome)! } : undefined),
  set: vi.fn((nome: string, valor: string, _opcoes: OpcoesCookie) => { void _opcoes; estado.dados.set(nome, valor); }),
}));

vi.mock('@/lib/env', () => ({ obterEnv: () => ({ COOKIE_SECRET: estado.cookieSecret }) }));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => storePadrao) }));

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

beforeEach(() => {
  estado.cookieSecret = 'segredo-cookie-idempotencia-teste-0123456789abcdef';
  estado.dados.clear();
  storePadrao.set.mockClear();
  vi.useFakeTimers().setSystemTime(new Date('2026-11-30T15:00:00.000Z'));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('lib/idempotencia.ts — ciclo da Idempotency-Key no BFF', () => {
  it('gera UUID v4, grava cookie HttpOnly assinado sem vazar segredo e reutiliza no mesmo revisaoHash', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const chave = await obterOuCriarChave('hash-rev-1');
    expect(chave).toMatch(UUID_V4);
    expect(storePadrao.set).toHaveBeenCalledTimes(1);
    const [nome, valor, opcoes] = storePadrao.set.mock.calls[0]!;
    expect(nome).toBe('__Host-idempotencia');
    expect(opcoes).toEqual({ httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: TTL_IDEMPOTENCIA_SEGUNDOS });
    expect('domain' in opcoes).toBe(false);
    expect(valor).not.toContain(estado.cookieSecret);
    expect(await lerChaveIdempotencia('hash-rev-1')).toBe(chave);
    expect(await obterOuCriarChave('hash-rev-1')).toBe(chave);
    expect(storePadrao.set).toHaveBeenCalledTimes(1);
  });

  it('usa prefixo dev_ em HTTP local fora de produção e descarta cookie com maxAge 0', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
    expect(nomeCookieIdempotencia()).toBe('dev_idempotencia');
    expect(opcoesCookieIdempotencia()).toMatchObject({ httpOnly: true, secure: false, path: '/' });
    await obterOuCriarChave('hash-local', storePadrao);
    await descartarChave(storePadrao);
    expect(storePadrao.set).toHaveBeenLastCalledWith('dev_idempotencia', '', { httpOnly: true, secure: false, sameSite: 'lax', path: '/', maxAge: 0 });
    expect(await lerChaveIdempotencia('hash-local', storePadrao)).toBeNull();
  });

  it('renova a chave quando revisaoHash muda e rejeita revisaoHash vazio', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const chave1 = await obterOuCriarChave('hash-a');
    const chave2 = await obterOuCriarChave('hash-b');
    expect(chave2).toMatch(UUID_V4);
    expect(chave2).not.toBe(chave1);
    expect(await lerChaveIdempotencia('hash-a')).toBeNull();
    expect(await lerChaveIdempotencia('hash-b')).toBe(chave2);
    await expect(obterOuCriarChave('   ')).rejects.toThrow(TypeError);
  });

  it('ignora e renova cookie adulterado, malformado ou com outro COOKIE_SECRET', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const original = await obterOuCriarChave('hash-seguro');
    const bruto = estado.dados.get('__Host-idempotencia')!;
    const [payload, sig] = bruto.split('.') as [string, string];
    const alterado = Buffer.from(JSON.stringify({ chave: original, revisaoHash: 'hash-seguro', expiraEm: 9e15 })).toString('base64url');
    for (const ruim of [
      `${payload}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`,
      `${payload}.${sig.slice(0, 10)}`,
      `${alterado}.${sig}`,
      'malformado-sem-ponto',
      `${payload}.${sig}.extra`,
      'nao!base64.assinatura',
    ]) {
      estado.dados.set('__Host-idempotencia', ruim);
      expect(await lerChaveIdempotencia('hash-seguro')).toBeNull();
      const renovada = await obterOuCriarChave('hash-seguro');
      expect(renovada).toMatch(UUID_V4);
      expect(renovada).not.toBe(original);
    }
    estado.dados.set('__Host-idempotencia', bruto);
    estado.cookieSecret = 'outro-segredo-diferente-0123456789abcdef0123456789';
    expect(await lerChaveIdempotencia('hash-seguro')).toBeNull();
    expect(await obterOuCriarChave('hash-seguro')).not.toBe(original);
  });

  it('expira a chave após o prazo curto e renova automaticamente', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const inicial = await obterOuCriarChave('hash-ttl');
    vi.advanceTimersByTime((TTL_IDEMPOTENCIA_SEGUNDOS - 1) * 1000);
    expect(await obterOuCriarChave('hash-ttl')).toBe(inicial);
    vi.advanceTimersByTime(1000);
    expect(await lerChaveIdempotencia('hash-ttl')).toBeNull();
    const renovada = await obterOuCriarChave('hash-ttl');
    expect(renovada).toMatch(UUID_V4);
    expect(renovada).not.toBe(inicial);
  });
});
