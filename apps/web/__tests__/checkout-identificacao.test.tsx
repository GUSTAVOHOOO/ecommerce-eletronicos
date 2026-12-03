import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), refresh: vi.fn(), etapaQuery: null as string | null, redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: vi.fn() }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh }), usePathname: () => '/checkout', useSearchParams: () => new URLSearchParams(mocks.etapaQuery ? { etapa: mocks.etapaQuery } : {}) }));
import LayoutCheckout from '@/app/(loja)/checkout/layout';
import CheckoutPage from '@/app/(loja)/checkout/page';

const UUID = '123e4567-e89b-42d3-a456-426614174000';
const cliente = { id: UUID, papel: 'CLIENTE', nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const carrinho = { id: UUID, tokenVisitante: null, subtotalCentavos: 18990, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null, totalEstimadoCentavos: 18990, avisos: [], itens: [{ produtoId: UUID, produtoNome: 'Mouse MX', produtoSlug: 'mouse-mx', imagemPrincipalUrl: null, quantidade: 1, precoAnteriorCentavos: 18990, precoAtualCentavos: 18990, precoAlterado: false, subtotalCentavos: 18990, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }] };
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const mockApi = (contaAtual: unknown, carrinhoAtual: unknown) => mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/conta') ? resJson(contaAtual) : url.endsWith('/conta/enderecos') ? resJson({ itens: [] }) : url.endsWith('/carrinho') ? resJson(carrinhoAtual) : resJson({ mensagem: 'Novo link enviado.' }, 202));

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.etapaQuery = null; vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('checkout: layout e etapa Identificação (M2-11)', () => {
  it('redireciona sem sessão para /login com retorno validado e carrinho vazio para /carrinho', async () => {
    await expect(CheckoutPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/login?retorno=%2Fcheckout');
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.jar.set('__Host-acesso', 'jwt-cliente');
    mockApi(cliente, { ...carrinho, itens: [], subtotalCentavos: 0, totalEstimadoCentavos: 0 });
    await expect(CheckoutPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/carrinho');
  });
  it('bloqueia avanço quando e-mail não verificado (RN-PED-01) e reenvia verificação', async () => {
    const user = userEvent.setup();
    mocks.jar.set('__Host-acesso', 'jwt-cliente');
    mockApi({ ...cliente, emailVerificado: false }, carrinho);
    await expect(CheckoutPage({ searchParams: Promise.resolve({ etapa: 'endereco' }) })).rejects.toThrow('REDIRECT:/checkout');
    render(await CheckoutPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('ana@exemplo.com', { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/Verifique seu e-mail antes de continuar/i);
    expect(screen.queryByRole('link', { name: /Continuar para Endereço/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reenviar e-mail de verificação' }));
    expect(await screen.findByText('Novo link enviado.')).toBeInTheDocument();
    expect(mocks.fetch).toHaveBeenLastCalledWith('http://api.test/v1/auth/verificacao-email/reenvio', expect.objectContaining({ method: 'POST' }));
  });
  it('permite avançar quando e-mail verificado, exibe resumo lateral e marca aria-current nas 4 etapas', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cliente');
    mockApi(cliente, carrinho);
    render(await CheckoutPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('link', { name: 'Continuar para Endereço' })).toHaveAttribute('href', '/checkout?etapa=endereco');
    const resumo = screen.getByRole('complementary', { name: 'Resumo do Pedido' });
    expect(within(resumo).getByText(/Mouse MX/)).toBeInTheDocument();
    expect(within(resumo).getAllByText(/R\$\s*189,90/)).toHaveLength(3);
    render(await CheckoutPage({ searchParams: Promise.resolve({ etapa: 'endereco' }) }));
    expect(screen.getByRole('heading', { name: '2. Endereço de Entrega' })).toBeInTheDocument();
    mocks.etapaQuery = 'endereco';
    render(<LayoutCheckout><div>conteúdo</div></LayoutCheckout>);
    const nav = screen.getByRole('navigation', { name: 'Etapas do checkout' });
    expect(within(nav).getAllByRole('listitem')).toHaveLength(4);
    expect(within(nav).getByText('Endereço').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(within(nav).getByText('Identificação').closest('li')).not.toHaveAttribute('aria-current');
  });
  it('mantém FluxoCheckout montado em etapa=pagamento e etapa=revisao durante re-render RSC sem redirecionar', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cliente');
    mockApi(cliente, carrinho);
    const pag = render(await CheckoutPage({ searchParams: Promise.resolve({ etapa: 'pagamento' }) }));
    expect(screen.getByRole('heading', { name: '2. Endereço de Entrega' })).toBeInTheDocument();
    pag.unmount();
    render(await CheckoutPage({ searchParams: Promise.resolve({ etapa: 'revisao' }) }));
    expect(screen.getByRole('heading', { name: '2. Endereço de Entrega' })).toBeInTheDocument();
    expect(mocks.fetch).toHaveBeenCalledWith('http://api.test/v1/conta/enderecos', expect.anything());
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it('não redireciona para /carrinho em etapa=revisao com carrinho vazio pós-confirmação, mantendo redirect nas etapas iniciais', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cliente');
    mockApi(cliente, { ...carrinho, itens: [], subtotalCentavos: 0, totalEstimadoCentavos: 0 });
    await expect(CheckoutPage({ searchParams: Promise.resolve({ etapa: 'identificacao' }) })).rejects.toThrow('REDIRECT:/carrinho');
    await expect(CheckoutPage({ searchParams: Promise.resolve({ etapa: 'endereco' }) })).rejects.toThrow('REDIRECT:/carrinho');
    await expect(CheckoutPage({ searchParams: Promise.resolve({ etapa: 'pagamento' }) })).rejects.toThrow('REDIRECT:/carrinho');
    mocks.redirect.mockClear();
    render(await CheckoutPage({ searchParams: Promise.resolve({ etapa: 'revisao' }) }));
    expect(screen.getByRole('heading', { name: '2. Endereço de Entrega' })).toBeInTheDocument();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
