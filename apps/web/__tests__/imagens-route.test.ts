import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const env = vi.hoisted(() => ({
  API_BASE_URL: 'http://api.test/v1',
  BFF_PROXY_SHARED_SECRET: 'segredo-proxy-bff-super-confidencial-123456',
  BFF_TRUST_INGRESS_CLIENT_IP: false,
}));
vi.mock('@/lib/env', () => ({ obterEnv: () => env }));

import { GET } from '@/app/imagens/[arquivo]/route';

const ARQUIVO_VALIDO = '50000000-0000-4000-8000-000000000001.webp';
const BYTES_WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

const chamarRota = (arquivo: string) =>
  GET(new NextRequest(`https://loja.example/imagens/${encodeURIComponent(arquivo)}`), {
    params: Promise.resolve({ arquivo }),
  });

describe('GET /imagens/[arquivo]', () => {
  it.each([
    '..',
    '../segredo.webp',
    'pasta/50000000-0000-4000-8000-000000000001.webp',
    '50000000-0000-4000-8000-000000000001.png',
    '50000000-0000-4000-8000-000000000001.svg',
    'invalido.webp',
  ])('rejeita nome inválido (%s) com 400 sem chamar a API', async (arquivo) => {
    const resposta = await chamarRota(arquivo);
    expect(resposta.status).toBe(400);
    expect(resposta.headers.get('cache-control')).toBe('no-store');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('repassa imagem WebP válida com Cache-Control immutable e corpo binário preservado', async () => {
    fetchMock.mockResolvedValue(
      new Response(BYTES_WEBP, {
        status: 200,
        headers: {
          'content-type': 'image/webp',
          'content-length': String(BYTES_WEBP.byteLength),
          'x-correlation-id': 'corr-img-200',
        },
      }),
    );
    const resposta = await chamarRota(ARQUIVO_VALIDO);

    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('content-type')).toBe('image/webp');
    expect(resposta.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(resposta.headers.get('x-content-type-options')).toBe('nosniff');
    expect(resposta.headers.get('content-length')).toBe(String(BYTES_WEBP.byteLength));
    expect(new Uint8Array(await resposta.arrayBuffer())).toEqual(BYTES_WEBP);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`http://api.test/v1/imagens/${ARQUIVO_VALIDO}`);
    expect(init.method).toBe('GET');
    expect(init.cache).toBe('force-cache');
  });

  it('retorna 404 com no-store quando a imagem não existe na API', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Não encontrado', detail: 'Ausente' }), {
        status: 404,
        headers: { 'content-type': 'application/problem+json' },
      }),
    );
    const resposta = await chamarRota(ARQUIVO_VALIDO);
    expect(resposta.status).toBe(404);
    expect(resposta.headers.get('cache-control')).toBe('no-store');
  });

  it('retorna 502 sem vazar detalhes internos quando ocorre falha na API', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED interno'));
    const resposta = await chamarRota(ARQUIVO_VALIDO);
    expect(resposta.status).toBe(502);
    expect(resposta.headers.get('cache-control')).toBe('no-store');
    expect(await resposta.text()).not.toContain('ECONNREFUSED');
  });
});
