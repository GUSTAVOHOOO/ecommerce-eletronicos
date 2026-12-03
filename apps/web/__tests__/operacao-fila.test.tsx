import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), pathname: '/operacao/pedidos', notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, usePathname: () => mocks.pathname, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/AlternadorTema', () => ({ AlternadorTema: () => <div data-testid="alternador-tema" /> }));
vi.mock('@/components/notificacoes/SinoNotificacoes', () => ({ SinoNotificacoes: () => <div data-testid="sino-notificacoes" /> }));
import LayoutLogistica from '@/app/(logistica)/layout';
import FilaOperacaoPage from '@/app/(logistica)/operacao/pedidos/page';
import { FilaOperacao } from '@/components/operacao/FilaOperacao';
import { detalharPedidoOperacao, listarFilaOperacao, pedidoOperacaoResumoSchema, type PedidoOperacaoResumoSaida } from '@/lib/operacao';

const [ID1, ID2, ID3] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174003'];
const operador = { id: ID1, papel: 'OPERADOR_LOGISTICO', nome: 'Rafael Souza', email: 'op@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const atrasado: PedidoOperacaoResumoSaida = { id: ID1, numero: 381, status: 'PAGO', totalItens: 2, itens: [{ nomeProduto: 'Notebook Pro 14', quantidade: 2 }], cidade: 'Sao Paulo', uf: 'SP', cep: '01310100', pagoEm: '2026-11-23T12:14:00Z', enviadoEm: null, atrasado: true, temOcorrenciaAberta: false, transportadora: null, codigoRastreio: null };
const bloqueado: PedidoOperacaoResumoSaida = { id: ID2, numero: 402, status: 'EM_SEPARACAO', totalItens: 1, itens: [{ nomeProduto: 'SSD 2TB', quantidade: 1 }], cidade: 'Curitiba', uf: 'PR', cep: '80010000', pagoEm: '2026-11-26T17:55:00Z', enviadoEm: null, atrasado: false, temOcorrenciaAberta: true, transportadora: null, codigoRastreio: null };
const detalhe = { id: ID1, numero: 381, status: 'PAGO', atrasado: true, pagoEm: '2026-11-23T12:14:00Z', enviadoEm: null, entregueEm: null, prazoEntregaDiasUteis: 5, transportadora: null, codigoRastreio: null, enderecoEntrega: { destinatario: 'Ana', cep: '01310-100', logradouro: 'Av Paulista', numero: '100', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' }, itens: [{ id: ID2, produtoId: ID3, produtoNome: 'SSD 2TB', produtoMarca: 'Volt', quantidade: 1, precoUnitarioOriginalCentavos: 89900, precoUnitarioCentavos: 89900, promocaoId: null, descontoCupomCentavos: 0, totalCentavos: 89900, pesoUnitarioGramas: 120 }], historico: [{ id: ID3, statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'PAGO', autorPapel: 'SISTEMA', observacao: null, criadoEm: '2026-11-23T12:14:00Z' }], ocorrencias: [] };
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.pathname = '/operacao/pedidos'; vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Operação Logística BFF, Fila e RBAC (M3-13)', () => {
  it('BFF monta query no listarFilaOperacao, aplica no-store, valida Zod e detalharPedidoOperacao rejeita id inválido', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [atrasado], page: 2, size: 10, total: 15 })).mockResolvedValueOnce(resJson({ itens: [], page: 1, size: 20, total: 0 })).mockResolvedValueOnce(resJson({ itens: [{ id: 'ruim' }], page: 1, size: 20, total: 1 })).mockResolvedValueOnce(resJson(detalhe));
    expect([pedidoOperacaoResumoSchema.safeParse(atrasado).success, pedidoOperacaoResumoSchema.safeParse(({ ...atrasado, cep: '01310-10' }) as unknown).success]).toEqual([true, false]);
    expect((await listarFilaOperacao({ status: 'PAGO', page: 2, size: 10, atrasado: true })).itens).toHaveLength(1);
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api.test/v1/operacao/pedidos?status=PAGO&atrasado=true&page=2&size=10');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer jwt-op');
    await listarFilaOperacao({ status: 'CANCELADO', page: 0 });
    expect(mocks.fetch.mock.calls[1]?.[0]).toBe('http://api.test/v1/operacao/pedidos?page=1');
    await expect(listarFilaOperacao()).rejects.toThrow();
    await expect(detalharPedidoOperacao('nao-uuid')).rejects.toThrow('NOT_FOUND');
    expect((await detalharPedidoOperacao(ID1)).numero).toBe(381);
    expect(mocks.fetch.mock.calls[3]?.[0]).toBe(`http://api.test/v1/operacao/pedidos/${ID1}`);
  });
  it('FilaOperacao renderiza FIFO com atraso textual, ocorrência bloqueada, links, paginação e estado vazio', () => {
    const { rerender } = render(<FilaOperacao pedidos={[atrasado, bloqueado]} paginaAtual={1} totalItens={25} itensPorPagina={20} />);
    const itens = Array.from(screen.getByRole('list', { name: 'Fila FIFO de Pedidos' }).querySelectorAll(':scope > li') as NodeListOf<HTMLLIElement>);
    expect(itens[0]).toHaveTextContent('#381');
    expect(within(itens[0]!).getByRole('list', { name: 'Produtos do pedido #381' }).querySelector('li')).toHaveTextContent(/2.*Notebook Pro 14/);
    expect(itens[0]?.querySelector('p:nth-of-type(2)')).toHaveTextContent(/Destino: Sao Paulo\/SP.*CEP 01310-100/);
    expect(within(itens[0]!).getByText('Atrasado: mais de 2 dias úteis')).toBeInTheDocument();
    expect(within(itens[0]!).getByRole('link', { name: 'Ver pedido #381' })).toHaveAttribute('href', `/operacao/pedidos/${ID1}`);
    expect(itens[1]).toHaveTextContent('#402');
    expect(within(itens[1]!).getByText('Ocorrência aberta — separação bloqueada')).toBeInTheDocument();
    expect(within(itens[1]!).getByRole('link', { name: 'Ver pedido #402' })).toHaveAttribute('href', `/operacao/pedidos/${ID2}`);
    expect(screen.getByText('Página 1 de 2 · 25 pedidos')).toBeInTheDocument();
    rerender(<FilaOperacao pedidos={[]} paginaAtual={1} totalItens={0} itensPorPagina={20} />);
    expect(screen.getByRole('heading', { name: 'Fila de separação vazia' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver pedidos Enviados' })).toHaveAttribute('href', '/operacao/pedidos?status=ENVIADO');
    expect(screen.getByRole('link', { name: 'Atrasados' })).toHaveAttribute('href', '/operacao/pedidos?atrasado=true');
    expect(screen.getByRole('link', { name: 'Com ocorrência aberta' })).toHaveAttribute('href', '/operacao/pedidos?ocorrenciaAberta=true');
    rerender(<FilaOperacao pedidos={[atrasado]} statusAtivo="PAGO" atrasadoAtivo paginaAtual={1} totalItens={1} itensPorPagina={20} />);
    expect(screen.getByText('Página 1 de 1 · 1 pedido')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Atrasados' })).toHaveAttribute('aria-current', 'page');
  });
  it('RBAC do layout e página barra visitante/cliente/admin, renderiza sino e redireciona página fora do intervalo', async () => {
    await expect(LayoutLogistica({ children: <p>ok</p> })).rejects.toThrow('REDIRECT:/login?retorno=%2Foperacao%2Fpedidos');
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson({ ...operador, papel: 'CLIENTE' })).mockResolvedValueOnce(resJson({ ...operador, papel: 'ADMINISTRADOR' }));
    await expect(LayoutLogistica({ children: <p>ok</p> })).rejects.toThrow('REDIRECT:/acesso-negado');
    await expect(LayoutLogistica({ children: <p>ok</p> })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson(operador));
    render(await LayoutLogistica({ children: <p>Conteúdo fila</p> }));
    expect(screen.getByTestId('sino-notificacoes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Navegação do Operador Logístico' });
    expect(within(nav).getByRole('link', { name: 'Fila de Pedidos' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Notificações' })).toHaveAttribute('href', '/operacao/notificacoes');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    mocks.fetch.mockResolvedValueOnce(resJson(operador)).mockResolvedValueOnce(resJson({ itens: [atrasado], page: 1, size: 20, total: 1 }));
    render(await FilaOperacaoPage({ searchParams: Promise.resolve({ status: 'INVALIDO', atrasado: 'true', ocorrenciaAberta: 'true', page: '1' }) }));
    expect(screen.getByRole('heading', { name: 'Fila de Pedidos' })).toBeInTheDocument();
    expect(mocks.fetch.mock.calls.at(-1)?.[0]).toBe('http://api.test/v1/operacao/pedidos?atrasado=true&ocorrenciaAberta=true&page=1');
    mocks.fetch.mockResolvedValueOnce(resJson(operador)).mockResolvedValueOnce(resJson({ itens: [], page: 99, size: 20, total: 21 }));
    await expect(FilaOperacaoPage({ searchParams: Promise.resolve({ page: '99' }) })).rejects.toThrow('REDIRECT:/operacao/pedidos?page=2');
    mocks.fetch.mockResolvedValueOnce(resJson(operador)).mockResolvedValueOnce(resJson({ itens: [], page: 99, size: 20, total: 21 }));
    await expect(FilaOperacaoPage({ searchParams: Promise.resolve({ status: 'PAGO', atrasado: 'true', page: '99' }) })).rejects.toThrow('REDIRECT:/operacao/pedidos?status=PAGO&atrasado=true&page=2');
    mocks.fetch.mockResolvedValueOnce(resJson(operador)).mockResolvedValueOnce(resJson({ itens: [], page: 99, size: 20, total: 0 }));
    await expect(FilaOperacaoPage({ searchParams: Promise.resolve({ page: '99' }) })).resolves.toBeTruthy();
  });
});
