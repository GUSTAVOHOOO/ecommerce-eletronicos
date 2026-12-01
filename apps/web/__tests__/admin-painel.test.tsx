import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), pathname: '/admin', redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: mocks.redirect, usePathname: () => mocks.pathname }));
vi.mock('@/components/AlternadorTema', () => ({ AlternadorTema: () => <div data-testid="alternador-tema" /> }));
vi.mock('@/components/notificacoes/SinoNotificacoes', () => ({ SinoNotificacoes: () => <button type="button" aria-label="Notificações, 2 não lidas">2</button> }));
import LayoutAdmin from '@/app/(admin)/layout';
import AdminPainelPage from '@/app/(admin)/admin/page';
import { obterPainelAdmin, type PainelAdminSaida } from '@/lib/admin-painel';

const [USR_1, PROD_1, PROD_2] = ['123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174010', '123e4567-e89b-42d3-a456-426614174011'];
const conta = (papel: 'CLIENTE' | 'OPERADOR_LOGISTICO' | 'ADMINISTRADOR') => ({ id: USR_1, papel, nome: 'Camila Duarte', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' });
const ZERADO: PainelAdminSaida = { receitaDiaCentavos: 0, receitaMesCentavos: 0, ticketMedioMesCentavos: 0, pedidosPorStatus: [], produtosAbaixoEstoqueMinimo: [], totalPedidosAtrasados: 0, totalOcorrenciasAbertas: 0 };
const POPULADO: PainelAdminSaida = { receitaDiaCentavos: 1849000, receitaMesCentavos: 34287000, ticketMedioMesCentavos: 231669, pedidosPorStatus: [{ status: 'PAGO', quantidade: 3 }, { status: 'ENTREGUE', quantidade: 7 }], produtosAbaixoEstoqueMinimo: [{ id: PROD_1, nome: 'SSD NVMe 2 TB', estoque: 2, estoqueMinimo: 5 }, { id: PROD_2, nome: 'Fone ANC Pro', estoque: 5, estoqueMinimo: 5 }], totalPedidosAtrasados: 2, totalOcorrenciasAbertas: 4 };
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.pathname = '/admin'; vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Painel do Administrador: BFF, Layout, NavAdmin e Dashboard (M4-02)', () => {
  it('obterPainelAdmin envia no-store + Bearer, valida Zod estrito e trata erros 401/403/500', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockResolvedValueOnce(resJson(POPULADO)).mockResolvedValueOnce(resJson({ ...ZERADO, campoExtra: 1 })).mockResolvedValueOnce(resJson({ title: 'Não autenticado', status: 401, code: 'NAO_AUTENTICADO' }, 401)).mockResolvedValueOnce(resJson({ title: 'Negado', status: 403, code: 'ACESSO_NEGADO' }, 403)).mockResolvedValueOnce(resJson({ title: 'Erro', status: 500, code: 'ERRO_INTERNO' }, 500));
    expect((await obterPainelAdmin('/admin')).receitaDiaCentavos).toBe(1849000);
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api.test/v1/admin/painel');
    expect(init.cache).toBe('no-store');
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer jwt-adm');
    await expect(obterPainelAdmin('/admin')).rejects.toThrow();
    await expect(obterPainelAdmin('/admin')).rejects.toThrow('REDIRECT:/sessao-expirada?retorno=%2Fadmin');
    await expect(obterPainelAdmin('/admin')).rejects.toThrow('REDIRECT:/acesso-negado');
    await expect(obterPainelAdmin('/admin')).rejects.toThrow();
  });
  it('LayoutAdmin aplica RBAC, renderiza barra superior, Sair e NavAdmin com aria-current preciso', async () => {
    await expect(LayoutAdmin({ children: <p>ok</p> })).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin');
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson(conta('CLIENTE'))).mockResolvedValueOnce(resJson(conta('OPERADOR_LOGISTICO')));
    await expect(LayoutAdmin({ children: <p>ok</p> })).rejects.toThrow('REDIRECT:/acesso-negado');
    await expect(LayoutAdmin({ children: <p>ok</p> })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockResolvedValueOnce(resJson(conta('ADMINISTRADOR')));
    render(await LayoutAdmin({ children: <p>Conteúdo admin</p> }));
    expect(screen.getByText('Painel do Administrador')).toBeInTheDocument();
    expect(screen.getByText('Camila Duarte')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notificações, 2 não lidas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Navegação do Painel do Administrador' });
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    for (const [r, h] of [['Pedidos e Estornos', '/admin/pedidos'], ['Ocorrências', '/admin/ocorrencias'], ['Categorias', '/admin/categorias'], ['Produtos', '/admin/produtos'], ['Cupons', '/admin/cupons'], ['Frete e Limites', '/admin/frete'], ['Avaliações', '/admin/avaliacoes'], ['Contas internas', '/admin/contas-internas'], ['Notificações', '/admin/notificacoes'], ['Vitrine', '/']] as const) expect(within(nav).getByRole('link', { name: r })).toHaveAttribute('href', h);
    cleanup(); mocks.pathname = '/admin/pedidos'; mocks.fetch.mockResolvedValueOnce(resJson(conta('ADMINISTRADOR')));
    render(await LayoutAdmin({ children: <p>Pedidos</p> }));
    const navPed = screen.getByRole('navigation', { name: 'Navegação do Painel do Administrador' });
    expect(within(navPed).getByRole('link', { name: 'Pedidos e Estornos' })).toHaveAttribute('aria-current', 'page');
    expect(within(navPed).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });
  it('AdminPainelPage exibe R$ 0,00 sem NaN/Infinity com zero pedidos e renderiza indicadores/alertas populados', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockResolvedValueOnce(resJson(conta('ADMINISTRADOR'))).mockResolvedValueOnce(resJson(ZERADO));
    const { container } = render(await AdminPainelPage());
    expect(screen.getAllByText(/R\$\s*0,00/)).toHaveLength(3);
    expect(container.textContent).not.toMatch(/NaN|Infinity/);
    expect(screen.getByText('Nenhum produto no ou abaixo do estoque mínimo.')).toBeInTheDocument();
    cleanup(); mocks.fetch.mockResolvedValueOnce(resJson(conta('ADMINISTRADOR'))).mockResolvedValueOnce(resJson(POPULADO));
    render(await AdminPainelPage());
    expect(screen.getByText(/R\$\s*18\.490,00/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*342\.870,00/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*2\.316,69/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver pedidos atrasados' })).toHaveAttribute('href', '/admin/pedidos?atrasado=true');
    expect(screen.getByRole('link', { name: 'Ver ocorrências abertas' })).toHaveAttribute('href', '/admin/ocorrencias?status=ABERTA');
    const listaStatus = screen.getByRole('list', { name: 'Distribuição de Pedidos por Status' });
    expect(within(listaStatus).getByText('3 (30,0%)')).toBeInTheDocument();
    expect(within(listaStatus).getByText('7 (70,0%)')).toBeInTheDocument();
    const itensEstoque = within(screen.getByRole('list', { name: 'Produtos abaixo do Estoque Mínimo' })).getAllByRole('listitem');
    expect(itensEstoque[0]).toHaveTextContent('SSD NVMe 2 TB');
    expect(within(itensEstoque[0]!).getByRole('link', { name: 'Ajustar estoque' })).toHaveAttribute('href', `/admin/produtos/${PROD_1}/estoque`);
    expect(itensEstoque[1]).toHaveTextContent('No limite');
  });
});
