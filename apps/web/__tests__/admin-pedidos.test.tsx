import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), refresh: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: mocks.notFound, useRouter: () => ({ refresh: mocks.refresh }) }));
import { cancelarPedidoAdmin } from '@/app/(admin)/admin/pedidos/[id]/actions';
import AdminDetalhePedidoPage from '@/app/(admin)/admin/pedidos/[id]/page';
import AdminPedidosPage from '@/app/(admin)/admin/pedidos/page';
import { FormCancelarPedidoAdmin } from '@/components/admin/FormCancelarPedidoAdmin';
import { dataDiaSpParaUtcIso, detalharPedidoAdmin, listarPedidosAdmin, pedidoAdminResumoSchema, temEstornoComFalha, validarPeriodoPedidos, type PedidoAdminDetalheSaida, type PedidoAdminResumo } from '@/lib/admin-pedidos';
const PED_ID = '11111111-1111-4111-8111-111111111111', CLI_ID = '22222222-2222-4222-8222-222222222222', OC_ID = '33333333-3333-4333-8333-333333333333';
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: '423e4567-e89b-42d3-a456-426614174004', papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const resumoMock: PedidoAdminResumo = { id: PED_ID, numero: 100375, status: 'CANCELADO', clienteId: CLI_ID, clienteNome: 'Thiago Martins', totalCentavos: 389900, atrasado: false, temOcorrenciaAberta: true, criadoEm: '2026-11-24T12:00:00Z', pagoEm: '2026-11-24T12:05:00Z', temEstornoComFalha: true };
const detalheMock = (status: PedidoAdminDetalheSaida['status'] = 'PAGO'): PedidoAdminDetalheSaida => ({ id: PED_ID, numero: 100375, status, formaPagamento: 'PIX', parcelas: 1, subtotalCentavos: 389900, descontoCupomCentavos: 0, cupomCodigo: null, freteCentavos: 0, freteGratis: true, totalCentavos: 389900, pesoTotalGramas: 1500, regiaoFreteDigito: '0', prazoEntregaDiasUteis: 3, enderecoEntrega: { destinatario: 'Thiago Martins', cep: '01310100', logradouro: 'Av. Paulista', numero: '1000', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' }, prazoPagamentoEm: '2026-11-25T12:00:00Z', pagoEm: '2026-11-24T12:05:00Z', enviadoEm: null, entregueEm: null, canceladoEm: null, motivoCancelamento: null, transportadora: null, codigoRastreio: null, criadoEm: '2026-11-24T12:00:00Z', itens: [{ id: '44444444-4444-4444-8444-444444444444', produtoId: '55555555-5555-4555-8555-555555555555', produtoNome: 'Notebook Pro 14', produtoMarca: 'Volt', quantidade: 1, precoUnitarioOriginalCentavos: 389900, precoUnitarioCentavos: 389900, promocaoId: null, descontoCupomCentavos: 0, totalCentavos: 389900, pesoUnitarioGramas: 1500 }], historico: [{ id: '66666666-6666-4666-8666-666666666666', statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: status, autorPapel: 'SISTEMA', observacao: 'Pagamento confirmado.', criadoEm: '2026-11-24T12:05:00Z' }], pagamentos: [{ id: '77777777-7777-4777-8777-777777777777', pedidoId: PED_ID, forma: 'PIX', status: 'APROVADO', valorCentavos: 389900, parcelas: 1, cartaoBandeira: null, cartaoUltimos4: null, pixCopiaECola: null, boletoLinhaDigitavel: null, expiraEm: null, motivoRecusa: null, aprovadoEm: '2026-11-24T12:05:00Z', criadoEm: '2026-11-24T12:00:00Z' }], estornos: [{ id: '88888888-8888-4888-8888-888888888888', pagamentoId: '77777777-7777-4777-8777-777777777777', valorCentavos: 389900, status: 'FALHOU', motivo: 'Timeout no gateway PIX', concluidoEm: null, criadoEm: '2026-11-24T13:00:00Z' }], cliente: { id: CLI_ID, nome: 'Thiago Martins', email: 'thiago@exemplo.com', anonimizado: false }, atrasado: true, ocorrencias: [{ id: OC_ID, pedidoId: PED_ID, numeroPedido: 100375, tipo: 'AVARIA', descricao: 'Embalagem danificada', status: 'ABERTA', abertaPorId: CLI_ID, abertaPorNome: 'Operador Logístico', resolucao: null, observacaoResolucao: null, resolvidaPorId: null, resolvidaPorNome: null, resolvidaEm: null, criadoEm: '2026-11-24T12:30:00Z' }] });
beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
describe('Pedidos Admin /admin/pedidos e /[id] (M4-20)', () => {
  it('BFF usa no-store, encaminha filtros e chama notFound() para UUID inválido', async () => {
    await expect(detalharPedidoAdmin('nao-eh-uuid')).rejects.toThrow('NOT_FOUND'); expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [resumoMock], page: 1, size: 20, total: 1 }));
    const res = await listarPedidosAdmin({ q: '100375', status: 'CANCELADO', atrasado: true, ocorrenciaAberta: true, estornoComFalha: true, page: 2 });
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect([pedidoAdminResumoSchema.safeParse(resumoMock).success, pedidoAdminResumoSchema.safeParse(Object.fromEntries(Object.entries(resumoMock).filter(([k]) => k !== 'temEstornoComFalha'))).success, temEstornoComFalha(resumoMock)]).toEqual([true, false, true]);
    expect(res.itens).toHaveLength(1); expect(init.cache).toBe('no-store'); expect(url).toContain('numero=100375'); expect(url).toContain('estornoComFalha=true'); expect(url).toContain('atrasado=true');
  });
  it('cancelarPedidoAdmin rejeita motivo vazio, executa cancelamento com sucesso e trata 409', async () => {
    const vazio = await cancelarPedidoAdmin(PED_ID, { motivo: '   ' });
    expect(!vazio.ok && vazio.errors?.motivo?.[0]).toMatch(/motivo obrigatório/i); expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson({ id: PED_ID, status: 'CANCELADO' })).mockResolvedValueOnce(resJson({ codigo: 'TRANSICAO_INVALIDA', title: '409', detail: 'Já enviado' }, 409));
    expect(await cancelarPedidoAdmin(PED_ID, { motivo: 'Cliente solicitou cancelamento por telefone' })).toEqual({ ok: true });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/pedidos'); expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/pedidos/${PED_ID}`);
    const conflito = await cancelarPedidoAdmin(PED_ID, { motivo: 'Cancelamento tardio após envio' });
    expect(!conflito.ok && conflito.erro).toMatch(/já foi enviado, entregue ou cancelado/i);
  });
  it('AdminPedidosPage e AdminDetalhePedidoPage aplicam filtro estornoComFalha e destaque visual + textual D-57', async () => {
    mocks.jar.clear(); await expect(AdminPedidosPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Fpedidos');
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : u.includes(`/admin/pedidos/${PED_ID}`) ? detalheMock('PAGO') : { itens: [resumoMock], page: 1, size: 20, total: 1 }));
    const { unmount } = render(await AdminPedidosPage({ searchParams: Promise.resolve({ estornoComFalha: 'true' }) }));
    expect(screen.getByRole('checkbox', { name: 'Estornos com falha' })).toBeChecked(); expect(screen.getByRole('heading', { name: /Estornos com falha \(D-57\)/i })).toBeInTheDocument(); expect(screen.getByText('Atenção prioritária')).toBeInTheDocument(); expect(screen.getByText('Estorno com falha').closest('tr')).toHaveClass('border-l-destructive');
    unmount();
    render(await AdminDetalhePedidoPage({ params: Promise.resolve({ id: PED_ID }) }));
    expect(screen.getByRole('alert')).toHaveTextContent(/estorno com falha/i); expect(screen.getByText('Timeout no gateway PIX')).toBeInTheDocument(); expect(screen.getByText(/Embalagem danificada/)).toBeInTheDocument(); expect(screen.getByLabelText('Motivo obrigatório do cancelamento')).toBeInTheDocument();
  });
  it('FormCancelarPedidoAdmin oculta em ENVIADO/ENTREGUE/CANCELADO, exige motivo obrigatório e exibe erro 409', async () => {
    for (const st of ['ENVIADO', 'ENTREGUE', 'CANCELADO'] as const) { const { container, unmount } = render(<FormCancelarPedidoAdmin pedidoId={PED_ID} numeroPedido={100375} status={st} totalCentavos={389900} />); expect(container).toBeEmptyDOMElement(); unmount(); }
    const u = userEvent.setup(), aoCancelar = vi.fn().mockResolvedValueOnce({ ok: false, erro: 'Este pedido já foi enviado, entregue ou cancelado e não pode mais ser cancelado.' }).mockResolvedValueOnce({ ok: true });
    render(<FormCancelarPedidoAdmin pedidoId={PED_ID} numeroPedido={100375} status="PAGO" totalCentavos={389900} aoCancelar={aoCancelar} />);
    await u.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/motivo obrigatório/i)); expect(aoCancelar).not.toHaveBeenCalled();
    await u.type(screen.getByLabelText('Motivo obrigatório do cancelamento'), 'Estoque danificado na conferência'); await u.click(screen.getByRole('button', { name: 'Confirmar cancelamento' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/já foi enviado, entregue ou cancelado/i));
    await u.click(screen.getByRole('button', { name: 'Confirmar cancelamento' })); await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Pedido #100375 cancelado com motivo registrado/i)); expect(mocks.refresh).toHaveBeenCalled();
  });
  it('filtra pedidos por periodo convertendo America/Sao_Paulo para UTC e valida De <= Ate (DEF-01)', async () => {
    expect(dataDiaSpParaUtcIso('2026-11-24', false)).toBe('2026-11-24T03:00:00.000Z');
    expect(dataDiaSpParaUtcIso('2026-11-24', true)).toBe('2026-11-25T02:59:59.999Z');
    expect(validarPeriodoPedidos('2026-11-24', '2026-11-24')).toBeNull();
    expect(validarPeriodoPedidos('2026-11-25', '2026-11-24')).toMatch(/menor ou igual/i);
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [resumoMock], page: 1, size: 20, total: 1 }));
    await listarPedidosAdmin({ criadoDe: '2026-11-24', criadoAte: '2026-11-26' });
    const [urlPeriodo] = mocks.fetch.mock.calls[0] as [string];
    expect(urlPeriodo).toContain(`criadoDe=${encodeURIComponent('2026-11-24T03:00:00.000Z')}`);
    expect(urlPeriodo).toContain(`criadoAte=${encodeURIComponent('2026-11-27T02:59:59.999Z')}`);
    mocks.fetch.mockClear();
    mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : { itens: [resumoMock], page: 1, size: 20, total: 1 }));
    const { unmount } = render(await AdminPedidosPage({ searchParams: Promise.resolve({ criadoDe: '2026-11-26', criadoAte: '2026-11-24' }) }));
    expect(screen.getByRole('alert')).toHaveTextContent(/menor ou igual/i);
    expect(screen.getByLabelText('De')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Até')).toHaveAttribute('aria-invalid', 'true');
    expect(mocks.fetch.mock.calls.some(([u]) => String(u).includes('/admin/pedidos'))).toBe(false);
    unmount();
  });
});
