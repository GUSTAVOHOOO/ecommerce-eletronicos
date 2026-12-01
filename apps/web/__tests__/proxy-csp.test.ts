import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { renovar } = vi.hoisted(() => ({ renovar: vi.fn() }));
vi.mock('@/lib/auth', () => ({ renovarSessao: renovar }));

import nextConfig from '@/next.config';
import { proxy } from '@/proxy';

const req = (caminho: string) => new NextRequest(`https://loja.example${caminho}`);

describe('CSP imposta com nonce no proxy e cabeçalhos em next.config (PROD-02, PROD-03)', () => {
  beforeEach(() => { vi.stubEnv('APP_BASE_URL', 'https://loja.example'); renovar.mockReset(); });
  afterEach(() => vi.unstubAllEnvs());

  it('impõe Content-Security-Policy com nonce único por requisição sem expor x-nonce nem Report-Only', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const [r1, r2] = await Promise.all([proxy(req('/')), proxy(req('/login'))]);
    const csp1 = r1.headers.get('content-security-policy') ?? '';
    const csp2 = r2.headers.get('content-security-policy') ?? '';
    const nonce1 = r1.headers.get('x-middleware-request-x-nonce');
    const nonce2 = r2.headers.get('x-middleware-request-x-nonce');

    expect(nonce1).toBeTruthy();
    expect(nonce2).toBeTruthy();
    expect(nonce1).not.toBe(nonce2);
    expect(r1.headers.get('x-nonce')).toBeNull();
    expect(r2.headers.get('x-nonce')).toBeNull();
    expect(r1.headers.get('content-security-policy-report-only')).toBeNull();
    expect(r1.headers.get('x-middleware-request-content-security-policy')).toBe(csp1);
    expect(csp1).toContain(`script-src 'self' 'nonce-${nonce1}' 'strict-dynamic'`);
    expect(csp1).not.toContain("'unsafe-eval'");
    expect(csp1).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    for (const d of [
      "default-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
      "font-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'self'",
      "form-action 'self'", "frame-ancestors 'none'",
    ]) expect(csp1).toContain(d);
    expect(csp2).toContain(`'nonce-${nonce2}'`);
  });

  it("habilita 'unsafe-eval' em script-src apenas em development e aplica CSP em redirecionamentos", async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const dev = await proxy(req('/'));
    const nonceDev = dev.headers.get('x-middleware-request-x-nonce');
    expect(dev.headers.get('content-security-policy')).toContain(`script-src 'self' 'nonce-${nonceDev}' 'strict-dynamic' 'unsafe-eval'`);

    vi.stubEnv('NODE_ENV', 'production');
    const redir = await proxy(req('/admin'));
    expect(redir.status).toBe(307);
    expect(redir.headers.get('content-security-policy')).toContain("object-src 'none'");
    expect(redir.headers.get('x-nonce')).toBeNull();
  });

  it('remove Content-Security-Policy-Report-Only de next.config preservando demais cabeçalhos', async () => {
    const regras = await nextConfig.headers?.();
    const chaves = (regras?.find((r) => r.source === '/:path*')?.headers ?? []).map((h) => h.key);
    expect(chaves).not.toContain('Content-Security-Policy-Report-Only');
    expect(chaves).toEqual(expect.arrayContaining(['X-Content-Type-Options', 'Referrer-Policy', 'X-Frame-Options', 'Permissions-Policy']));
    expect(regras?.find((r) => r.source === '/recuperar-senha')?.headers).toContainEqual({ key: 'Referrer-Policy', value: 'no-referrer' });
  });
});
