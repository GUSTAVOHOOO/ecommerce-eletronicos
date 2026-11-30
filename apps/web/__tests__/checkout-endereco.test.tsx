import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), etapaQuery: 'endereco' as string | null, redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }), revalidatePath: vi.fn() }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: vi.fn() }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, usePathname: () => '/checkout', useSearchParams: () => new URLSearchParams(mocks.etapaQuery ? { etapa: mocks.etapaQuery } : {}) }));
import LayoutCheckout from '@/app/(loja)/checkout/layout';
import CheckoutPage from '@/app/(loja)/checkout/page';

const ID1 = '123e4567-e89b-42d3-a456-426614174001', ID2 = '123e4567-e89b-42d3-a456-426614174002', ID3 = '123e4567-e89b-42d3-a456-426614174003';
const cliente = { id: ID1, papel: 'CLIENTE', nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const endCasa = { id: ID1, apelido: 'Casa', destinatario: 'Ana Souza', cep: '01310200', logradouro: 'Av. Paulista', numero: '1578', complemento: 'Apto 42', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', padrao: true };
const endTrab = { id: ID2, apelido: 'Escritório', destinatario: 'Ana Souza', cep: '20011904', logradouro: 'Rua da Assembleia', numero: '100', complemento: null, bairro: 'Centro', cidade: 'Rio de Janeiro', uf: 'RJ', padrao: false };
const endNovo = { id: ID3, apelido: 'Estúdio', destinatario: 'Ana Souza', cep: '30140071', logradouro: 'Avenida Brasil', numero: '500', complemento: null, bairro: 'Santa Efigênia', cidade: 'Belo Horizonte', uf: 'MG', padrao: false };
const fazerCarrinho = (cep?: string | null) => {
  const frete = !cep ? null : { cep, regiaoFreteDigito: cep[0] ?? '0', pesoTotalGramas: 350, valorCentavos: cep === '01310200' ? 0 : 2490, freteGratis: cep === '01310200', prazoEntregaDiasUteis: cep === '01310200' ? 2 : 3, faltaParaFreteGratisCentavos: cep === '01310200' ? 0 : 10911 };
  return { id: ID1, tokenVisitante: null, subtotalCentavos: 18990, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: frete, totalEstimadoCentavos: 18990 + (frete?.valorCentavos ?? 0), avisos: [], itens: [{ produtoId: ID1, produtoNome: 'Mouse MX', produtoSlug: 'mouse-mx', imagemPrincipalUrl: null, quantidade: 1, precoAnteriorCentavos: 18990, precoAtualCentavos: 18990, precoAlterado: false, subtotalCentavos: 18990, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }] };
};
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const mockApi = (enderecos: unknown[]) => mocks.fetch.mockImplementation(async (input: string, init?: RequestInit) => {
  const u = new URL(input), p = u.pathname;
  return p.endsWith('/conta') ? resJson(cliente) : p.endsWith('/conta/enderecos') ? (init?.method === 'POST' ? resJson(endNovo, 201) : resJson({ itens: enderecos })) : p.endsWith('/cep/30140071') ? resJson({ cep: '30140071', logradouro: 'Avenida Brasil', bairro: 'Santa Efigênia', cidade: 'Belo Horizonte', uf: 'MG' }) : p.endsWith('/carrinho') ? resJson(fazerCarrinho(u.searchParams.get('cep'))) : resJson({ status: 404 }, 404);
});

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-cliente'); mocks.etapaQuery = 'endereco'; window.history.replaceState(null, '', '/checkout?etapa=endereco'); window.localStorage.clear(); window.sessionStorage.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('checkout: estado no cliente e etapa Endereço (M2-12)', () => {
  it('escolhe endereço salvo, recalcula frete para o CEP, avança só com endereço e põe só ?etapa na URL', async () => {
    const user = userEvent.setup(); const replaceSpy = vi.spyOn(window.history, 'replaceState'); mockApi([endCasa, endTrab]);
    render(<LayoutCheckout>{await CheckoutPage({ searchParams: Promise.resolve({ etapa: 'endereco' }) })}</LayoutCheckout>);
    expect(screen.getByText(/Frete para o CEP/)).toHaveTextContent(/01310-200.*Região 0/);
    expect(screen.getByText('Frete grátis')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Escritório/ }));
    expect(await screen.findByText(/Região 2/)).toHaveTextContent('20011-904');
    const resumo = screen.getByRole('complementary', { name: 'Resumo do Pedido' });
    expect(within(resumo).getByText(/R\$\s*24,90/)).toBeInTheDocument(); expect(within(resumo).getByText(/R\$\s*214,80/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Cadastrar novo Endereço/ }));
    const btnContinuar = screen.getByRole('button', { name: 'Continuar para Pagamento' });
    expect(btnContinuar).toBeDisabled(); expect(screen.getByText(/Escolha ou cadastre um Endereço de Entrega/i)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Escritório/ })); await user.click(btnContinuar);
    expect(screen.getByRole('heading', { name: '3. Forma de Pagamento' })).toBeInTheDocument();
    expect(replaceSpy).toHaveBeenLastCalledWith(null, '', '/checkout?etapa=pagamento');
    expect(window.location.search).toBe('?etapa=pagamento'); expect(window.location.href).not.toMatch(/endereco|frete|cartao|cupom|20011904/i);
    expect(window.localStorage.length).toBe(0); expect(window.sessionStorage.length).toBe(0);
    expect(within(screen.getByRole('navigation', { name: 'Etapas do checkout' })).getByText('Pagamento').closest('li')).toHaveAttribute('aria-current', 'step');
  });
  it('mostra cadastro ViaCEP sem endereço, exige endereço para avançar e volta à etapa 2 no reload', async () => {
    const user = userEvent.setup(); mockApi([]);
    await expect(CheckoutPage({ searchParams: Promise.resolve({ etapa: 'pagamento' }) })).rejects.toThrow('REDIRECT:/checkout?etapa=endereco');
    render(await CheckoutPage({ searchParams: Promise.resolve({ etapa: 'endereco' }) }));
    const btnContinuar = screen.getByRole('button', { name: 'Continuar para Pagamento' });
    expect(btnContinuar).toBeDisabled(); expect(screen.getByText(/ainda não tem um Endereço de Entrega cadastrado/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Apelido'), 'Estúdio'); await user.type(screen.getByLabelText('Destinatário'), 'Ana Souza');
    await user.type(screen.getByLabelText('CEP'), '30140-071'); await user.click(screen.getByRole('button', { name: 'Buscar CEP' }));
    expect(await screen.findByDisplayValue('Avenida Brasil')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Número'), '500'); await user.click(screen.getByRole('button', { name: 'Salvar endereço' }));
    expect(await screen.findByText(/Região 3/)).toHaveTextContent('30140-071'); expect(btnContinuar).toBeEnabled();
  });
});
