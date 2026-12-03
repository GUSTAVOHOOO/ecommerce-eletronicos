import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => <header data-testid="cabecalho" /> }));

import MeusPedidosPage from '@/app/(cliente)/pedidos/page';
import { ListaPedidos } from '@/components/pedido/ListaPedidos';
import { listarMeusPedidos, type PedidoResumoSaida } from '@/lib/pedidos';

const ID1 = '123e4567-e89b-42d3-a456-426614174001', ID2 = '123e4567-e89b-42d3-a456-426614174002';
const cliente = { id: ID1, papel: 'CLIENTE', nome: 'Ana', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const pedidoAntigo: PedidoResumoSaida = { id: ID1, numero: 100001, status: 'PAGO', formaPagamento: 'CARTAO_CREDITO', totalCentavos: 429900, totalItens: 2, prazoPagamentoEm: '2026-11-26T15:00:00Z', criadoEm: '2026-11-26T14:22:00Z' };
const pedidoNovo: PedidoResumoSaida = { id: ID2, numero: 100002, status: 'AGUARDANDO_PAGAMENTO', formaPagamento: 'PIX', totalCentavos: 103880, totalItens: 1, prazoPagamentoEm: '2026-11-27T19:45:00Z', criadoEm: '2026-11-27T19:15:00Z' };
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('BFF listarMeusPedidos (M3-03)', () => {
  it('monta query string com status/page/size, no-store e ignora status/page inválidos', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [pedidoAntigo], page: 2, size: 10, total: 15 })).mockResolvedValueOnce(resJson({ itens: [], page: 1, size: 20, total: 0 }));
    expect((await listarMeusPedidos({ status: 'PAGO', page: 2, size: 10 })).itens).toHaveLength(1);
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api.test/v1/pedidos?status=PAGO&page=2&size=10');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer jwt-cli');
    await listarMeusPedidos({ status: 'INEXISTENTE', page: 0 });
    expect(mocks.fetch.mock.calls[1]?.[0]).toBe('http://api.test/v1/pedidos?page=1');
  });
});

describe('Tela /pedidos e ListaPedidos (M3-03)', () => {
  it('renderiza lista mais novo primeiro, links de detalhe, filtro ativo e paginação', () => {
    render(<ListaPedidos pedidos={[pedidoAntigo, pedidoNovo]} statusAtivo="PAGO" paginaAtual={2} totalItens={30} itensPorPagina={10} />);
    const itens = within(screen.getByRole('list', { name: 'Lista de Pedidos' })).getAllByRole('listitem');
    expect(itens[0]).toHaveTextContent('#100002');
    expect(itens[1]).toHaveTextContent('#100001');
    expect(screen.getByRole('link', { name: 'Ver detalhe do Pedido #100002' })).toHaveAttribute('href', `/pedidos/${ID2}`);
    expect(screen.getByRole('link', { name: 'Ver detalhe do Pedido #100001' })).toHaveAttribute('href', `/pedidos/${ID1}`);
    expect(screen.getByRole('link', { name: 'Pagar agora' })).toHaveAttribute('href', `/checkout/${ID2}/pagamento`);
    expect(screen.getByText(/R\$\s*4\.299,00/)).toBeInTheDocument();
    const navFiltro = screen.getByRole('navigation', { name: 'Filtrar por Status do Pedido' });
    expect(within(navFiltro).getByRole('link', { name: 'Pago' })).toHaveAttribute('aria-current', 'page');
    expect(within(navFiltro).getByRole('link', { name: 'Enviado' })).toHaveAttribute('href', '/pedidos?status=ENVIADO');
    expect(screen.getByRole('link', { name: 'Anterior' })).toHaveAttribute('href', '/pedidos?status=PAGO&page=1');
    expect(screen.getByRole('link', { name: 'Página 2' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', '/pedidos?status=PAGO&page=3');
    expect(screen.getByText('Página 2 de 3 · 30 pedidos')).toBeInTheDocument();
  });

  it('usa rótulo singular "pedido" na paginação quando há 1 item', () => {
    render(<ListaPedidos pedidos={[pedidoNovo]} paginaAtual={1} totalItens={1} itensPorPagina={20} />);
    expect(screen.getByText('Página 1 de 1 · 1 pedido')).toBeInTheDocument();
  });

  it('exibe estado vazio com CTA para vitrine sem filtro e limpar filtro quando filtrado', () => {
    const { rerender } = render(<ListaPedidos pedidos={[]} paginaAtual={1} totalItens={0} itensPorPagina={20} />);
    expect(screen.getByRole('heading', { name: /Você ainda não fez nenhum Pedido/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explorar Produtos' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('navigation', { name: 'Paginação de resultados' })).not.toBeInTheDocument();
    rerender(<ListaPedidos pedidos={[]} statusAtivo="CANCELADO" paginaAtual={1} totalItens={0} itensPorPagina={20} />);
    expect(screen.getByRole('heading', { name: /Nenhum Pedido encontrado com este filtro/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Limpar filtro' })).toHaveAttribute('href', '/pedidos');
  });

  it('exige papel CLIENTE com retorno /pedidos e cai em todos para status inválido na URL', async () => {
    await expect(MeusPedidosPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/login?retorno=%2Fpedidos');
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson({ ...cliente, papel: 'OPERADOR_LOGISTICO' }));
    await expect(MeusPedidosPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson(cliente)).mockResolvedValueOnce(resJson({ itens: [pedidoNovo], page: 2, size: 20, total: 21 }));
    render(await MeusPedidosPage({ searchParams: Promise.resolve({ status: 'INVALIDO', page: '2' }) }));
    expect(mocks.fetch.mock.calls[2]?.[0]).toBe('http://api.test/v1/pedidos?page=2');
    expect(within(screen.getByRole('navigation', { name: 'Filtrar por Status do Pedido' })).getByRole('link', { name: 'Todos' })).toHaveAttribute('aria-current', 'page');
  });
});
