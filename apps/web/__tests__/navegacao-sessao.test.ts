import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { ApiError } from '@/lib/api-error';
import { nomesCookies } from '@/lib/cookie';

const { renovar } = vi.hoisted(() => ({ renovar: vi.fn() }));
vi.mock('@/lib/auth', () => ({ renovarSessao: renovar }));
import { proxy } from '@/proxy';
import { GET } from '@/app/sessao-expirada/route';

beforeEach(() => {
  vi.stubEnv('APP_BASE_URL', 'https://loja.example');
  renovar.mockReset();
});

function requisicao(caminho: string, cookie?: string) {
  return new NextRequest(`https://host-inseguro.example${caminho}`, {
    headers: cookie ? { cookie } : {},
  });
}

describe('navegação de sessão', () => {
  it('redireciona visitante para login na origem configurada com retorno interno', async () => {
    const resposta = await proxy(requisicao('/pedidos?pagina=2'));
    const destino = new URL(resposta.headers.get('location')!);
    expect(destino.origin).toBe('https://loja.example');
    expect(destino.pathname).toBe('/login');
    expect(destino.searchParams.get('retorno')).toBe('/pedidos?pagina=2');
  });

  it('disponibiliza o par renovado no mesmo render e nos cookies de resposta', async () => {
    const nomes = nomesCookies();
    renovar.mockResolvedValue({ accessToken: 'novo-acesso', refreshToken: 'nova-renovacao' });
    const resposta = await proxy(requisicao('/conta', `${nomes.renovacao}=antiga`));
    expect(resposta.headers.get('x-middleware-request-cookie')).toContain(
      `${nomes.acesso}=novo-acesso`,
    );
    expect(resposta.headers.get('x-middleware-request-cookie')).toContain(
      `${nomes.renovacao}=nova-renovacao`,
    );
    expect(resposta.cookies.get(nomes.acesso)?.value).toBe('novo-acesso');
    expect(resposta.cookies.get(nomes.renovacao)?.value).toBe('nova-renovacao');
    expect(resposta.headers.get('x-middleware-request-x-nonce')).toBeTruthy();
    expect(resposta.headers.get('cache-control')).toBe('no-store');
  });

  it('limpa os cookies e encaminha sessão recusada ao login', async () => {
    const nomes = nomesCookies();
    renovar.mockRejectedValue(
      new ApiError({
        status: 401,
        codigo: 'SESSAO_REVOGADA',
        title: '',
        detail: '',
        correlationId: '',
      }),
    );
    const resposta = await proxy(requisicao('/admin', `${nomes.renovacao}=antiga`));
    expect(new URL(resposta.headers.get('location')!).searchParams.get('expirou')).toBe('1');
    expect(resposta.cookies.get(nomes.acesso)?.maxAge).toBe(0);
    expect(resposta.cookies.get(nomes.renovacao)?.maxAge).toBe(0);
  });

  it('preserva cookies na falha transitória sem divulgar o erro', async () => {
    renovar.mockRejectedValue(new Error('mensagem interna'));
    const resposta = await proxy(requisicao('/conta', `${nomesCookies().renovacao}=antiga`));
    expect(resposta.status).toBe(503);
    expect(resposta.cookies.getAll()).toHaveLength(0);
    expect(await resposta.text()).not.toContain('mensagem interna');
  });

  it('preserva a sessão e o Retry-After quando a renovação recebe 429', async () => {
    renovar.mockRejectedValue(
      new ApiError({
        status: 429,
        codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
        title: '',
        detail: 'Detalhe interno',
        correlationId: '',
        retryAfterSegundos: 20,
      }),
    );
    const resposta = await proxy(requisicao('/conta', `${nomesCookies().renovacao}=antiga`));
    expect(resposta.status).toBe(429);
    expect(resposta.headers.get('retry-after')).toBe('20');
    expect(resposta.cookies.getAll()).toHaveLength(0);
    expect(await resposta.text()).not.toContain('Detalhe interno');
  });

  it('rejeita retorno externo na limpeza da sessão', () => {
    const resposta = GET(requisicao('/sessao-expirada?retorno=%2F%2Fevil.example'));
    const destino = new URL(resposta.headers.get('location')!);
    expect(resposta.status).toBe(303);
    expect(destino.origin).toBe('https://loja.example');
    expect(destino.searchParams.get('retorno')).toBe('/');
    expect(resposta.headers.get('cache-control')).toBe('no-store');
    expect(resposta.cookies.get(nomesCookies().renovacao)?.maxAge).toBe(0);
  });
});
