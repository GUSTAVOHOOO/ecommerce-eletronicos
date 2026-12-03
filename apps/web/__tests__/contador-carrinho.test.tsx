import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), cookies: vi.fn(), headers: vi.fn(), fetch: vi.fn(), push: vi.fn() }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: mocks.cookies, headers: mocks.headers }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }), useSearchParams: () => new URLSearchParams(),
  redirect: vi.fn((url: string): never => { throw new Error(`REDIRECT:${url}`); }),
}));
vi.mock('@/components/AlternadorTema', () => ({ AlternadorTema: () => null }));

import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { ContadorCarrinho } from '@/components/ContadorCarrinho';

const [ID_1, ID_2, ID_CAR] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174099'];
const cliente = { id: ID_1, papel: 'CLIENTE', nome: 'Ana', email: 'ana@example.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const carrinhoCom = (quantidades: number[], tokenVisitante: string | null = 'tok-vis') => ({
  id: ID_CAR, tokenVisitante, subtotalCentavos: 10000, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null, totalEstimadoCentavos: 10000, avisos: [],
  itens: quantidades.map((q, i) => ({
    produtoId: i === 0 ? ID_1 : ID_2, produtoNome: 'Produto', produtoSlug: 'produto', imagemPrincipalUrl: null, quantidade: q,
    precoAnteriorCentavos: 10000, precoAtualCentavos: 10000, precoAlterado: false, subtotalCentavos: 10000 * q, produtoDesativado: false, estoqueDisponivel: 10, estoqueInsuficiente: false,
  })),
});
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => {
  vi.clearAllMocks(); mocks.jar.clear();
  mocks.cookies.mockImplementation(async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }));
  mocks.headers.mockResolvedValue(new Headers());
  vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test');
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('ContadorCarrinho e CabecalhoVitrine (M2-09)', () => {
  it('visitante sem cookies renderiza 0 sem chamar fetch', async () => {
    render(await ContadorCarrinho());
    expect(screen.getByText('0')).toHaveAttribute('data-contador-carrinho');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it('visitante com cookie de carrinho soma quantidades da API', async () => {
    mocks.jar.set('__Host-carrinho', 'tok-vis-1');
    mocks.fetch.mockResolvedValueOnce(resJson(carrinhoCom([2, 3])));
    render(await ContadorCarrinho());
    expect(screen.getByText('5')).toHaveAttribute('data-contador-carrinho');
    expect(mocks.fetch.mock.calls[0]![1].headers.get('x-carrinho-id')).toBe('tok-vis-1');
  });
  it('cliente autenticado soma quantidades via Bearer', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli-1');
    mocks.fetch.mockResolvedValueOnce(resJson(cliente)).mockResolvedValueOnce(resJson(carrinhoCom([1, 2], null)));
    render(await ContadorCarrinho());
    expect(screen.getByText('3')).toHaveAttribute('data-contador-carrinho');
    expect(mocks.fetch.mock.calls[1]![1].headers.get('authorization')).toBe('Bearer jwt-cli-1');
  });
  it('degrada para 0 sem quebrar em erro de rede ou HTTP 500', async () => {
    mocks.jar.set('__Host-carrinho', 'tok-erro');
    mocks.fetch.mockRejectedValueOnce(new Error('rede indisponivel'));
    const { unmount } = render(await ContadorCarrinho());
    expect(screen.getByText('0')).toHaveAttribute('data-contador-carrinho');
    unmount();
    mocks.fetch.mockResolvedValueOnce(resJson({ codigo: 'ERRO_INTERNO', title: 'Erro', detail: 'Falha' }, 500));
    render(await ContadorCarrinho());
    expect(screen.getByText('0')).toHaveAttribute('data-contador-carrinho');
  });
  it('renderiza link único /carrinho no CabecalhoVitrine e badge estático em design-system', () => {
    const { rerender } = render(<CabecalhoVitrine rotaAtiva="carrinho" quantidadeCarrinho={4} clienteLogado={false} />);
    const link = screen.getByRole('link', { name: 'Carrinho 4' });
    expect(link).toHaveAttribute('href', '/carrinho');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link.querySelector('[data-contador-carrinho]')).toHaveClass('min-w-[1.5rem]');
    rerender(<CabecalhoVitrine rotaAtiva="design-system" />);
    expect(screen.getByRole('link', { name: 'Carrinho 0' })).toHaveAttribute('href', '/carrinho');
    expect(mocks.cookies).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
