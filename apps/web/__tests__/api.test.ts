import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requisitarApi, type CaminhoContrato } from '@/lib/api';

const env = vi.hoisted(() => ({
  API_BASE_URL: 'http://api.test/v1',
  BFF_PROXY_SHARED_SECRET: 'secret',
  BFF_TRUST_INGRESS_CLIENT_IP: false,
}));
vi.mock('@/lib/env', () => ({ obterEnv: () => env }));
const opcoes = {
  metodo: 'get' as const,
  caminho: '/produtos' as CaminhoContrato,
  cache: 'force-cache' as const,
};
const fetchMock = vi.fn();

beforeEach(() => {
  env.BFF_TRUST_INGRESS_CLIENT_IP = false;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('transporte da API', () => {
  it('preserva o JSON contratual em 202', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ mensagem: 'Solicitação recebida.' }), { status: 202 }),
    );
    const resultado = await requisitarApi({
      metodo: 'post',
      caminho: '/auth/recuperacao-senha',
      corpo: { email: 'ana@example.test' },
      cache: 'no-store',
    });
    expect(resultado.dados.mensagem).toBe('Solicitação recebida.');
    expect(resultado.status).toBe(202);
  });
  it('mantém cache explícito, URL interna e correlationId em 204', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, { status: 204, headers: { 'x-correlation-id': 'retorno' } }),
    );
    const resultado = await requisitarApi({
      ...opcoes,
      consulta: { q: 'a b' },
      correlationId: 'origem',
    });
    expect(resultado).toEqual({ dados: undefined, status: 204, correlationId: 'retorno' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/produtos?q=a+b');
    expect(init.cache).toBe('force-cache');
    expect(init.headers.get('x-correlation-id')).toBe('origem');
    expect(init.redirect).toBe('error');
  });

  it('só encaminha um IP válido do cabeçalho dedicado com opt-in', async () => {
    fetchMock.mockImplementation(async () => new Response('{}'));
    const entrada = new Headers({
      'x-forwarded-for': '9.9.9.9',
      'x-ingress-client-ip': '2001:db8::1',
    });
    await requisitarApi({ ...opcoes, cabecalhosEntrada: entrada });
    expect(fetchMock.mock.calls[0]![1].headers.has('x-bff-proxy-secret')).toBe(false);
    env.BFF_TRUST_INGRESS_CLIENT_IP = true;
    await requisitarApi({ ...opcoes, cabecalhosEntrada: entrada });
    const headers = fetchMock.mock.calls[1]![1].headers;
    expect(headers.get('x-forwarded-for')).toBe('2001:db8::1');
    expect(headers.get('x-bff-proxy-secret')).toBe('secret');
    for (const ip of ['1.1.1.1, 2.2.2.2', 'invalid', '1.1.1.1:80']) {
      await requisitarApi({
        ...opcoes,
        cabecalhosEntrada: new Headers({ 'x-ingress-client-ip': ip }),
      });
      expect(fetchMock.mock.lastCall![1].headers.has('x-bff-proxy-secret')).toBe(false);
    }
  });

  it.each([
    'Authorization',
    'aUtHoRiZaTiOn',
    'X-Forwarded-For',
    'X-BFF-Proxy-Secret',
    'Cookie',
    'X-Ingress-Client-IP',
  ])('rejeita cabeçalho protegido %s', async (nome) => {
    await expect(
      requisitarApi({ ...opcoes, headersExtras: { [nome]: 'forjado' } }),
    ).rejects.toThrow('protegido');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejeita duplicatas com caixa diferente', async () => {
    await expect(
      requisitarApi({ ...opcoes, headersExtras: { Authorization: 'um', authorization: 'dois' } }),
    ).rejects.toThrow('protegido');
  });

  it('rejeita caminhos externos ou que escapam da base', async () => {
    for (const caminho of ['//evil.test/x', '/../outra', '/%2e%2e/other', '/x?y', '/{id}']) {
      await expect(
        requisitarApi({ ...opcoes, caminho: caminho as CaminhoContrato }),
      ).rejects.toThrow();
    }
    await expect(
      requisitarApi({
        ...opcoes,
        caminho: '/{id}' as CaminhoContrato,
        parametrosCaminho: { id: '..' },
      }),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([400, 401, 403, 404, 409, 422, 429, 500, 503])(
    'preserva status HTTP %s e metadados do erro',
    async (status) => {
      fetchMock.mockResolvedValue(
        new Response(JSON.stringify({ status: 200, codigo: 'FALHA', correlationId: 'corpo' }), {
          status,
          headers: { 'content-type': 'application/problem+json', 'retry-after': '12' },
        }),
      );
      await expect(requisitarApi(opcoes)).rejects.toMatchObject({
        status,
        codigo: 'FALHA',
        correlationId: 'corpo',
        retryAfterSegundos: 12,
      });
    },
  );

  it.each(['1.5', '1e2', '-1', 'Infinity'])('ignora Retry-After inválido %s', async (retry) => {
    fetchMock.mockResolvedValue(
      new Response('', {
        status: 429,
        headers: { 'retry-after': retry, 'x-correlation-id': 'cabecalho' },
      }),
    );
    await expect(requisitarApi(opcoes)).rejects.toMatchObject({
      status: 429,
      correlationId: 'cabecalho',
      retryAfterSegundos: undefined,
    });
  });

  it('limita o JSON e mantém o cancelamento do caller', async () => {
    fetchMock.mockResolvedValueOnce(new Response('"' + 'x'.repeat(1024 * 1024) + '"'));
    await expect(requisitarApi(opcoes)).rejects.toThrow('1 MiB');
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason));
        }),
    );
    const pendente = requisitarApi({ ...opcoes, signal: controller.signal });
    controller.abort(new Error('cancelada'));
    await expect(pendente).rejects.toThrow('cancelada');
  });

  it('aborta automaticamente após o timeout', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason));
        }),
    );
    const pendente = requisitarApi(opcoes);
    const verificacao = expect(pendente).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(15_000);
    await verificacao;
  });
});
