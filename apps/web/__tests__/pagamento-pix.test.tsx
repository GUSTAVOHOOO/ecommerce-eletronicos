import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), notFound: vi.fn((): never => { throw new Error('NEXT_NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, useRouter: () => ({ refresh: vi.fn() }) }));
import PagamentoPedidoPage from '@/app/(loja)/checkout/[pedidoId]/pagamento/page';
import { PainelPix } from '@/components/pagamento/PainelPix';
import { detalharPagamento } from '@/lib/pedidos';

const PED_ID = '123e4567-e89b-42d3-a456-426614174000', PAG_ID = '223e4567-e89b-42d3-a456-426614174001', PROD_ID = '323e4567-e89b-42d3-a456-426614174002';
const CODIGO_PIX = '00020126580014BR.GOV.BCB.PIX0136teste-pix-volteletronicos6304ABCD';
const cliente = { id: PED_ID, papel: 'CLIENTE', nome: 'Ana', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-11-30T10:00:00Z' };
const fazerPagamento = (expiraEm: string, status: 'PENDENTE' | 'APROVADO' = 'PENDENTE') => ({ id: PAG_ID, pedidoId: PED_ID, forma: 'PIX' as const, status, valorCentavos: 18990, parcelas: 1, cartaoBandeira: null, cartaoUltimos4: null, pixCopiaECola: CODIGO_PIX, boletoLinhaDigitavel: null, expiraEm, motivoRecusa: null, aprovadoEm: null, criadoEm: '2026-11-30T10:00:00.000Z' });
const fazerPedido = (extra: Record<string, unknown> = {}) => ({ id: PED_ID, numero: 100042, status: 'AGUARDANDO_PAGAMENTO' as const, formaPagamento: 'PIX' as const, parcelas: 1, subtotalCentavos: 18990, descontoCupomCentavos: 0, cupomCodigo: null, freteCentavos: 0, freteGratis: true, totalCentavos: 18990, pesoTotalGramas: 300, regiaoFreteDigito: '0', prazoEntregaDiasUteis: 2, enderecoEntrega: { destinatario: 'Ana', cep: '01310200', logradouro: 'Av. Paulista', numero: '1000', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' as const }, prazoPagamentoEm: '2026-11-30T10:30:00.000Z', pagoEm: null, enviadoEm: null, entregueEm: null, canceladoEm: null, motivoCancelamento: null, transportadora: null, codigoRastreio: null, criadoEm: '2026-11-30T10:00:00.000Z', itens: [{ id: PROD_ID, produtoId: PROD_ID, produtoNome: 'Mouse MX', produtoMarca: 'Volt', quantidade: 1, precoUnitarioOriginalCentavos: 18990, precoUnitarioCentavos: 18990, promocaoId: null, descontoCupomCentavos: 0, totalCentavos: 18990, pesoUnitarioGramas: 300 }], historico: [], pagamentos: [], estornos: [], ...extra });
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-cliente'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('tela de pagamento PIX (M2-17)', () => {
  it('exibe QR Code, copia-e-cola somente leitura e anuncia cópia em aria-live', async () => {
    const user = userEvent.setup(), writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const pagAtivo = fazerPagamento(new Date(Date.now() + 30 * 60_000).toISOString());
    mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/conta') ? resJson(cliente) : url.endsWith('/pagamentos') ? resJson({ itens: [pagAtivo] }) : resJson(fazerPedido({ pagamentos: [pagAtivo] })));
    render(await PagamentoPedidoPage({ params: Promise.resolve({ pedidoId: PED_ID }) }));
    expect(screen.getByRole('img', { name: /QR Code PIX do Pedido #100042/i })).toBeInTheDocument();
    const campo = screen.getByLabelText(/Pix Copia e Cola/i);
    expect(campo).toHaveAttribute('readonly');
    expect(campo).toHaveValue(CODIGO_PIX);
    await user.click(screen.getByRole('button', { name: /Copiar/i }));
    expect(writeText).toHaveBeenCalledWith(CODIGO_PIX);
    expect(screen.getByRole('status')).toHaveTextContent('Código copiado');
    expect(within(screen.getByRole('complementary', { name: 'Resumo do Pedido' })).getByText(/Mouse MX/)).toBeInTheDocument();
  });
  it('mantém erro <= 1 s com relógio do navegador adiantado 10 min e exibe CTA ao expirar', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T10:10:00.000Z'));
    const onExpirar = vi.fn();
    render(<PainelPix numeroPedido={100042} valorCentavos={18990} pagamento={fazerPagamento('2026-11-30T10:30:00.000Z')} agoraServidor="2026-11-30T10:00:00.000Z" onExpirar={onExpirar} />);
    expect(screen.getByText('30:00')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(65_000); });
    expect(screen.getByText('28:55')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1_735_000); });
    expect(onExpirar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: /Prazo esgotado/i })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /QR Code/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Refazer Pedido/i })).toHaveAttribute('href', '/carrinho');
  });
  it('mostra sucesso com comprovante em pedido PAGO, placeholder em boleto e notFound para outro cliente', async () => {
    const pagOk = fazerPagamento('2026-11-30T10:30:00.000Z', 'APROVADO');
    mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/conta') ? resJson(cliente) : url.endsWith(`/pagamentos/${PAG_ID}`) ? resJson(pagOk) : url.endsWith('/pagamentos') ? resJson({ itens: [pagOk] }) : resJson(fazerPedido({ status: 'PAGO', pagoEm: '2026-11-30T10:05:00.000Z', pagamentos: [pagOk] })));
    render(await PagamentoPedidoPage({ params: Promise.resolve({ pedidoId: PED_ID }) }));
    expect(screen.getByText(/Pagamento aprovado/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver comprovante/i })).toHaveAttribute('href', `/pedidos/${PED_ID}/comprovante`);
    expect((await detalharPagamento(PED_ID, PAG_ID)).status).toBe('APROVADO');
    mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/conta') ? resJson(cliente) : url.endsWith('/pagamentos') ? resJson({ itens: [] }) : resJson(fazerPedido({ formaPagamento: 'BOLETO' })));
    render(await PagamentoPedidoPage({ params: Promise.resolve({ pedidoId: PED_ID }) }));
    expect(screen.getByRole('heading', { name: /Boleto Bancário/i })).toBeInTheDocument();
    mocks.fetch.mockImplementation(async (url: string) => url.endsWith('/conta') ? resJson(cliente) : resJson({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Pedido não encontrado', detail: 'Pedido inexistente.' }, 404));
    await expect(PagamentoPedidoPage({ params: Promise.resolve({ pedidoId: PED_ID }) })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(PagamentoPedidoPage({ params: Promise.resolve({ pedidoId: 'id-invalido' }) })).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
