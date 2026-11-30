import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), print: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => <header data-testid="cabecalho" /> }));
import ComprovantePedidoPage from '@/app/(cliente)/pedidos/[id]/comprovante/page';

const UUID = '123e4567-e89b-42d3-a456-426614174000';
const cliente = { id: UUID, papel: 'CLIENTE', nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const comprovanteApi = {
  loja: { razaoSocial: 'Volt Eletrônicos Ltda.', cnpj: '12.345.678/0001-99', endereco: 'Av. Paulista, 1000', contatoEmail: 'atendimento@volteletronicos.exemplo', contatoTelefone: '(11) 3000-4000' },
  pedidoId: UUID, numero: 100042, criadoEm: '2026-11-25T12:42:00Z', clienteNome: 'Ana Souza', status: 'PAGO', formaPagamento: 'CARTAO_CREDITO', parcelas: 3,
  subtotalCentavos: 20000, descontoCupomCentavos: 2000, cupomCodigo: 'VOLT10', freteCentavos: 1500, totalCentavos: 19500, prazoEntregaDiasUteis: 2,
  enderecoEntrega: { destinatario: 'Ana Souza', cep: '01310100', logradouro: 'Av. Paulista', numero: '1578', complemento: 'Apto 42', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' },
  itens: [{ id: UUID, produtoId: UUID, produtoNome: 'Teclado Mecânico', produtoMarca: 'Keychron', quantidade: 2, precoUnitarioOriginalCentavos: 10000, precoUnitarioCentavos: 10000, promocaoId: null, descontoCupomCentavos: 2000, totalCentavos: 18000, pesoUnitarioGramas: 800 }],
  avisoGarantiaLegal: 'Garantia legal de 90 dias.', avisoDireitoArrependimento: 'Direito de arrependimento em 7 dias.', numeroCartaoCompleto: '4242424242424242',
};
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubGlobal('print', mocks.print); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('comprovante do pedido (M2-19)', () => {
  it('renderiza totais, loja, endereço, apenas últimos 4 dígitos do cartão e aciona window.print', async () => {
    const user = userEvent.setup();
    mocks.jar.set('__Host-acesso', 'jwt-cliente');
    mocks.fetch.mockResolvedValueOnce(resJson(cliente)).mockResolvedValueOnce(resJson(comprovanteApi)).mockResolvedValueOnce(resJson({ itens: [{ forma: 'CARTAO_CREDITO', status: 'APROVADO', cartaoBandeira: 'VISA', cartaoUltimos4: '4242' }] }));
    const { container } = render(await ComprovantePedidoPage({ params: Promise.resolve({ id: UUID }) }));
    expect(screen.getByRole('heading', { name: /Comprovante do Pedido #100042/i })).toBeInTheDocument();
    expect(screen.getByText(/Volt Eletrônicos Ltda\./)).toBeInTheDocument();
    expect(screen.getByText(/Teclado Mecânico/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*200,00/)).toBeInTheDocument();
    expect(screen.getByText(/-R\$\s*20,00/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*15,00/)).toBeInTheDocument();
    expect(screen.getByText(/R\$\s*195,00/)).toBeInTheDocument();
    expect(screen.getByText(/VISA.*•••• 4242.*3x sem juros/)).toBeInTheDocument();
    expect(container.textContent).not.toContain('4242424242424242');
    expect(container.querySelector('main#conteudo')).toHaveClass('print:bg-white');
    expect(screen.getByTestId('cabecalho').parentElement).toHaveClass('print:hidden');
    await user.click(screen.getByRole('button', { name: /Imprimir/i }));
    expect(mocks.print).toHaveBeenCalledTimes(1);
  });

  it('chama notFound no 404 da API (outro cliente) e exige sessão com retorno validado', async () => {
    await expect(ComprovantePedidoPage({ params: Promise.resolve({ id: UUID }) })).rejects.toThrow(`REDIRECT:/login?retorno=%2Fpedidos%2F${UUID}%2Fcomprovante`);
    mocks.jar.set('__Host-acesso', 'jwt-cliente');
    mocks.fetch.mockResolvedValueOnce(resJson(cliente)).mockResolvedValueOnce(resJson({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Não encontrado', detail: 'Inexistente' }, 404));
    await expect(ComprovantePedidoPage({ params: Promise.resolve({ id: UUID }) })).rejects.toThrow('NOT_FOUND');
    mocks.fetch.mockResolvedValueOnce(resJson(cliente));
    await expect(ComprovantePedidoPage({ params: Promise.resolve({ id: 'id-invalido' }) })).rejects.toThrow('NOT_FOUND');
  });
});
