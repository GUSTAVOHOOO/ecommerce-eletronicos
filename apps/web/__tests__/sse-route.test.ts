import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const env = vi.hoisted(() => ({
  NODE_ENV: 'test' as 'development' | 'test' | 'production', API_BASE_URL: 'http://api.test/v1',
  APP_BASE_URL: 'http://localhost:3000', COOKIE_SECRET: 'segredo-cookie-super-confidencial-1234567890',
  BFF_PROXY_SHARED_SECRET: 'segredo-proxy-bff-super-confidencial-123456',
  BFF_TRUST_INGRESS_CLIENT_IP: false, SSE_MOCK_ENABLED: false, NEXT_PUBLIC_APP_NAME: 'Loja',
}));
vi.mock('@/lib/env', () => ({ obterEnv: () => env }));
import { GET, dynamic, runtime } from '@/app/api/notificacoes/stream/route';

const ENC = new TextEncoder(), DEC = new TextDecoder(), fetchMock = vi.fn();
const req = (o?: { cookie?: string; headers?: Record<string, string>; url?: string; signal?: AbortSignal }) =>
  new NextRequest(o?.url ?? 'http://localhost:3000/api/notificacoes/stream', {
    headers: { ...(o?.cookie ? { cookie: o.cookie } : {}), ...o?.headers }, signal: o?.signal,
  });
const streamUp = () => {
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  const cancelado = vi.fn();
  return { stream: new ReadableStream<Uint8Array>({ start(c) { ctrl = c; }, cancel() { cancelado(); } }), ctrl, cancelado };
};
beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('APP_BASE_URL', 'http://localhost:3000');
  Object.assign(env, { NODE_ENV: 'test', API_BASE_URL: 'http://api.test/v1', SSE_MOCK_ENABLED: false });
  fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('GET /api/notificacoes/stream', () => {
  it('exporta runtime/dynamic e retorna 401 Problem Details sem sessão', async () => {
    expect([runtime, dynamic]).toEqual(['nodejs', 'force-dynamic']);
    const res = await GET(req());
    expect([res.status, res.headers.get('content-type')?.includes('application/problem+json')]).toEqual([401, true]);
    expect(await res.json()).toMatchObject({ status: 401, codigo: 'NAO_AUTENTICADO' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('usa URL fixa, redirect error, cabeçalhos SSE, Bearer e repassa só Last-Event-ID válido', async () => {
    const up = streamUp();
    fetchMock.mockResolvedValueOnce(new Response(up.stream, { status: 200 }));
    const res = await GET(req({ url: 'http://localhost:3000/api/notificacoes/stream?url=https://evil.test&x=1', cookie: 'dev_acesso=jwt-secreto-123', headers: { 'last-event-id': '42', 'x-custom': 'ignorar' } }));
    expect([res.status, res.headers.get('content-type'), res.headers.get('cache-control'), res.headers.get('connection'), res.headers.get('x-accel-buffering')])
      .toEqual([200, 'text/event-stream; charset=utf-8', 'no-cache, no-transform', 'keep-alive', 'no']);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect([url, init.redirect, init.headers.get('authorization'), init.headers.get('last-event-id'), init.headers.has('cookie'), init.headers.has('x-custom')])
      .toEqual(['http://api.test/v1/notificacoes/stream', 'error', 'Bearer jwt-secreto-123', '42', false, false]);
    up.ctrl.enqueue(ENC.encode('id: 43\nevent: PEDIDO_STATUS_ALTERADO\ndata: {"sequencia":43}\n\n'));
    up.ctrl.close();
    const reader = res.body!.getReader();
    expect([DEC.decode((await reader.read()).value).includes('id: 43'), (await reader.read()).done]).toEqual([true, true]);
  });
  it.each(['-1', 'abc', '1.5', '99999999999999999999', ''])('descarta Last-Event-ID inválido (%s)', async (invalido) => {
    const up = streamUp(); up.ctrl.close();
    fetchMock.mockResolvedValueOnce(new Response(up.stream, { status: 200 }));
    await GET(req({ cookie: 'dev_acesso=jwt-ok', headers: { 'last-event-id': invalido } }));
    expect(fetchMock.mock.calls[0]![1].headers.has('last-event-id')).toBe(false);
  });
  it('propaga abort, emite heartbeat a cada 15 s, fecha limpo em erro e repassa 429', async () => {
    vi.useFakeTimers();
    const ac = new AbortController(), up = streamUp();
    fetchMock.mockResolvedValueOnce(new Response(up.stream, { status: 200 }));
    const reader = (await GET(req({ cookie: 'dev_acesso=jwt-ok', signal: ac.signal }))).body!.getReader();
    await vi.advanceTimersByTimeAsync(15_000);
    expect([DEC.decode((await reader.read()).value), fetchMock.mock.calls[0]![1].signal.aborted]).toEqual([': ping\n\n', false]);
    ac.abort();
    expect([fetchMock.mock.calls[0]![1].signal.aborted, (await reader.read()).done, up.cancelado.mock.calls.length]).toEqual([true, true, 1]);
    const upErr = streamUp();
    fetchMock.mockResolvedValueOnce(new Response(upErr.stream, { status: 200 }));
    const resErr = await GET(req({ cookie: 'dev_acesso=jwt-ok' }));
    upErr.ctrl.error(new Error('queda upstream'));
    expect((await resErr.body!.getReader().read()).done).toBe(true);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ codigo: 'LIMITE_CONEXOES_SSE', title: 'Limite', detail: '5' }), { status: 429, headers: { 'content-type': 'application/problem+json', 'retry-after': '30' } }));
    const res429 = await GET(req({ cookie: 'dev_acesso=jwt-ok' }));
    expect([res429.status, res429.headers.get('retry-after')]).toEqual([429, '30']);
    expect(await res429.json()).toMatchObject({ codigo: 'LIMITE_CONEXOES_SSE' });
  });
  it('emite mock fora de produção e recusa mock em produção', async () => {
    Object.assign(env, { SSE_MOCK_ENABLED: true, NODE_ENV: 'development' });
    const mockReader = (await GET(req({ cookie: 'dev_acesso=jwt-ok', headers: { 'last-event-id': '0' } }))).body!.getReader();
    expect([fetchMock.mock.calls.length, DEC.decode((await mockReader.read()).value).includes('id: 1\nevent: PEDIDO_STATUS_ALTERADO')]).toEqual([0, true]);
    await mockReader.cancel();
    vi.stubEnv('NODE_ENV', 'production'); env.NODE_ENV = 'production';
    const up = streamUp(); up.ctrl.close();
    fetchMock.mockResolvedValueOnce(new Response(up.stream, { status: 200 }));
    const prodRes = await GET(req({ cookie: '__Host-acesso=jwt-prod' }));
    expect([prodRes.status, fetchMock.mock.calls.length, fetchMock.mock.calls[0]![0]]).toEqual([200, 1, 'http://api.test/v1/notificacoes/stream']);
  });
});
