import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirmarPedidoCheckout, type RevisaoPedidoSaida } from '@/app/(loja)/checkout/actions';
import { EstadoCheckoutProvider, useCheckout, type FormaPagamentoCheckout } from '@/components/checkout/EstadoCheckout';
import { EtapaRevisao } from '@/components/checkout/EtapaRevisao';
import { lerChaveIdempotencia } from '@/lib/idempotencia';
import type { EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';
import type { CarrinhoSaida } from '@/lib/schemas/carrinho';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), push: vi.fn(), revalidatePath: vi.fn(), revalidateTag: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false, COOKIE_SECRET: 'a'.repeat(64) }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); } }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ push: mocks.push }) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, revalidateTag: mocks.revalidateTag }));

const ID1 = '123e4567-e89b-42d3-a456-426614174001', ID2 = '123e4567-e89b-42d3-a456-426614174002', PED_ID = '123e4567-e89b-42d3-a456-426614174099', PAG_ID = '123e4567-e89b-42d3-a456-426614174088';
const HASH1 = 'a'.repeat(64), HASH2 = 'b'.repeat(64);
const cliente = { id: ID1, papel: 'CLIENTE', nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const endereco: EnderecoEntrega = { id: ID1, apelido: 'Casa', destinatario: 'Ana Souza', cep: '01310200', logradouro: 'Av. Paulista', numero: '1578', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', padrao: true };
const carrinho: CarrinhoSaida = { id: ID1, tokenVisitante: null, subtotalCentavos: 60000, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null, totalEstimadoCentavos: 60000, avisos: [], itens: [{ produtoId: ID2, produtoNome: 'Teclado Mecânico', produtoSlug: 'teclado', imagemPrincipalUrl: null, quantidade: 2, precoAnteriorCentavos: 30000, precoAtualCentavos: 30000, precoAlterado: false, subtotalCentavos: 60000, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }] };
const fazerRevisao = (forma: FormaPagamentoCheckout = 'PIX', revisaoHash = HASH1, total = 60000): RevisaoPedidoSaida => ({
  revisaoHash, formaPagamento: forma, parcelas: forma === 'CARTAO_CREDITO' ? 3 : 1, subtotalCentavos: total, descontoCupomCentavos: 0, cupomCodigo: null, freteCentavos: 0, freteGratis: true, totalCentavos: total, pesoTotalGramas: 900, regiaoFreteDigito: '0', prazoEntregaDiasUteis: 2,
  opcoesParcelamento: [{ parcelas: 1, valorParcelaCentavos: total, valorPrimeiraParcelaCentavos: total, totalCentavos: total }, { parcelas: 3, valorParcelaCentavos: Math.floor(total / 3), valorPrimeiraParcelaCentavos: total - Math.floor(total / 3) * 2, totalCentavos: total }],
  enderecoEntrega: { destinatario: 'Ana Souza', cep: '01310200', logradouro: 'Av. Paulista', numero: '1578', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' },
  itens: [{ produtoId: ID2, produtoNome: 'Teclado Mecânico', produtoMarca: 'Volt', quantidade: 2, precoUnitarioOriginalCentavos: 30000, precoUnitarioCentavos: 30000, promocaoId: null, descontoCupomCentavos: 0, totalCentavos: total, pesoUnitarioGramas: 450 }],
});
const pedidoResp = (forma: FormaPagamentoCheckout) => ({ id: PED_ID, numero: 100042, status: 'AGUARDANDO_PAGAMENTO', formaPagamento: forma, parcelas: forma === 'CARTAO_CREDITO' ? 3 : 1, totalCentavos: 60000 });
const pagResp = (forma: FormaPagamentoCheckout) => ({ id: PAG_ID, pedidoId: PED_ID, forma, status: forma === 'PIX' ? 'PENDENTE' : 'APROVADO', valorCentavos: 60000, parcelas: forma === 'CARTAO_CREDITO' ? 3 : 1, cartaoBandeira: forma === 'CARTAO_CREDITO' ? 'VISA' : null, cartaoUltimos4: forma === 'CARTAO_CREDITO' ? '0366' : null, pixCopiaECola: forma === 'PIX' ? '000201' : null, boletoLinhaDigitavel: null, expiraEm: '2026-12-01T12:00:00Z', motivoRecusa: null, aprovadoEm: null, criadoEm: '2026-12-01T11:30:00Z' });
const resJson = (body: unknown, status = 200, tipo = 'application/json') => new Response(JSON.stringify(body), { status, headers: { 'content-type': tipo } });
const prob = (status: number, codigo: string, detail: string, extras: Record<string, unknown> = {}) => resJson({ type: 'about:blank', title: codigo, status, detail, instance: '/v1/pedidos', correlationId: 'cid-1', codigo, erros: [], ...extras }, status, 'application/problem+json');
const storeFake = () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) });

function PalcoCartao({ comCartao = true, onCtx }: { comCartao?: boolean; onCtx?: (c: ReturnType<typeof useCheckout>) => void }) {
  const ctx = useCheckout(); onCtx?.(ctx);
  if (ctx.etapa === 'pagamento') return <button type="button" onClick={() => { ctx.definirPagamento({ formaPagamento: 'CARTAO_CREDITO', parcelas: 3, cartao: comCartao ? { numero: '4532015112830366', nome: 'ANA SOUZA', validade: '12/30', cvv: '321' } : null }); ctx.irParaEtapa('revisao'); }}>Ir para Revisão</button>;
  return <EtapaRevisao />;
}

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-cliente'); window.history.replaceState(null, '', '/checkout?etapa=revisao'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('confirmarPedidoCheckout e EtapaRevisao (M2-16)', () => {
  it('sucesso PIX: mantém botão desabilitado enquanto carrega, habilita ao concluir revisão, cria pedido com parcelas 1, chama criarPagamentoPedido, revalida e navega', async () => {
    const user = userEvent.setup(); let liberarRev!: (r: Response) => void;
    mocks.fetch.mockImplementation((url: string) => (url.endsWith('/conta') ? Promise.resolve(resJson(cliente)) : url.endsWith('/pedidos/revisao') ? new Promise<Response>((r) => { liberarRev = r; }) : url.endsWith('/pedidos') ? Promise.resolve(resJson(pedidoResp('PIX'), 201)) : Promise.resolve(resJson(pagResp('PIX'), 201))));
    render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={carrinho} etapaInicial="revisao"><EtapaRevisao /></EstadoCheckoutProvider>);
    const btn = screen.getByRole('button', { name: 'Confirmar Pedido' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(liberarRev).toBeTypeOf('function'));
    liberarRev(resJson(fazerRevisao('PIX', HASH1))); await screen.findByText('Teclado Mecânico');
    expect(btn).toBeEnabled();
    await user.click(btn); await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/checkout/${PED_ID}/pagamento`));
    const callPed = mocks.fetch.mock.calls.find(([u]) => String(u).endsWith('/pedidos'));
    expect(JSON.parse(String(callPed?.[1]?.body))).toEqual({ enderecoEntregaId: ID1, formaPagamento: 'PIX', parcelas: 1, revisaoHash: HASH1 });
    expect(new Headers(callPed?.[1]?.headers as HeadersInit).get('idempotency-key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(mocks.fetch.mock.calls.some(([u]) => String(u).endsWith(`/pedidos/${PED_ID}/pagamentos`))).toBe(true);
    expect(await lerChaveIdempotencia(HASH1, storeFake())).toBeNull();
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/carrinho'); expect(mocks.revalidatePath).toHaveBeenCalledWith('/pedidos'); expect(mocks.revalidateTag).toHaveBeenCalledWith('catalogo', 'max');
  });

  it('sucesso cartão: nunca envia cartão a POST /pedidos, envia nomeTitular a criarPagamentoPedido, limpa memória e navega mesmo em recusa; sem cartão volta à etapa pagamento', async () => {
    const user = userEvent.setup(), estado = { atual: null as ReturnType<typeof useCheckout> | null };
    mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : url.endsWith('/pedidos/revisao') ? resJson(fazerRevisao('CARTAO_CREDITO', HASH1)) : url.endsWith('/pedidos') ? resJson(pedidoResp('CARTAO_CREDITO'), 201) : prob(502, 'ERRO_INTERNO', 'Gateway indisponível')));
    const { unmount } = render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={carrinho} etapaInicial="pagamento"><PalcoCartao onCtx={(c) => { estado.atual = c; }} /></EstadoCheckoutProvider>);
    await user.click(screen.getByRole('button', { name: 'Ir para Revisão' })); await screen.findByText('Teclado Mecânico');
    await user.click(screen.getByRole('button', { name: 'Confirmar Pedido' }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith(`/checkout/${PED_ID}/pagamento`));
    expect(String(mocks.fetch.mock.calls.find(([u]) => String(u).endsWith('/pedidos'))?.[1]?.body)).not.toMatch(/4532|0366|321|"cartao"|cvv|validade/i);
    const corpoPag = JSON.parse(String(mocks.fetch.mock.calls.find(([u]) => String(u).endsWith(`/pedidos/${PED_ID}/pagamentos`))?.[1]?.body)) as { forma: string; parcelas: number; cartao?: { nomeTitular: string } };
    expect(corpoPag.forma).toBe('CARTAO_CREDITO'); expect(corpoPag.parcelas).toBe(3); expect(corpoPag.cartao?.nomeTitular).toBe('ANA SOUZA');
    expect(estado.atual?.cartao).toBeNull(); unmount();
    render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={carrinho} etapaInicial="pagamento"><PalcoCartao comCartao={false} /></EstadoCheckoutProvider>);
    await user.click(screen.getByRole('button', { name: 'Ir para Revisão' })); await screen.findByText('Teclado Mecânico');
    await user.click(screen.getByRole('button', { name: 'Confirmar Pedido' })); expect(screen.getByRole('button', { name: 'Ir para Revisão' })).toBeInTheDocument();
  });

  it('409 VALORES_ALTERADOS exibe diferenças, descarta chave e refaz revisão com nova Idempotency-Key', async () => {
    const user = userEvent.setup(); let revN = 0;
    mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : url.endsWith('/pedidos/revisao') ? resJson(fazerRevisao('PIX', ++revN === 1 ? HASH1 : HASH2, revN === 1 ? 60000 : 64000)) : prob(409, 'VALORES_ALTERADOS', 'Preços alterados.', { novosValores: { subtotalCentavos: 64000, descontoCupomCentavos: 0, freteCentavos: 0, totalCentavos: 64000, alteracoes: [{ produtoId: ID2, motivo: 'Promoção encerrada', precoAnteriorCentavos: 30000, precoAtualCentavos: 32000 }] } })));
    render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={carrinho} etapaInicial="revisao"><EtapaRevisao /></EstadoCheckoutProvider>);
    await screen.findByText('Teclado Mecânico'); const chave1 = await lerChaveIdempotencia(HASH1, storeFake());
    await user.click(screen.getByRole('button', { name: 'Confirmar Pedido' }));
    const alerta = await screen.findByRole('alert'); expect(alerta).toHaveTextContent(/Promoção encerrada/i); expect(alerta).toHaveTextContent(/R\$\s*640,00/);
    expect(await lerChaveIdempotencia(HASH1, storeFake())).toBeNull();
    await user.click(within(alerta).getByRole('button', { name: 'Atualizar revisão' })); await waitFor(() => expect(revN).toBe(2));
    const chave2 = await lerChaveIdempotencia(HASH2, storeFake()); expect(chave2).toMatch(/^[0-9a-f-]{36}$/i); expect(chave2).not.toBe(chave1);
  });

  it('409 ESTOQUE_INSUFICIENTE lista itens com link /carrinho e LIMITE_PEDIDOS_PENDENTES lista pendentes com link /pedidos', async () => {
    const user = userEvent.setup(); let modo: 'EST' | 'LIM' = 'EST';
    mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : url.endsWith('/pedidos/revisao') ? resJson(fazerRevisao('PIX', HASH1)) : modo === 'EST' ? prob(409, 'ESTOQUE_INSUFICIENTE', 'Sem estoque.', { itensSemEstoque: [{ produtoId: ID2, produtoNome: 'Teclado Mecânico', quantidadeSolicitada: 2, estoqueDisponivel: 0 }] }) : prob(409, 'LIMITE_PEDIDOS_PENDENTES', 'Limite atingido.', { limite: 3, pedidosPendentes: [{ id: PED_ID, numero: 100001, totalCentavos: 19900, prazoPagamentoEm: '2026-12-01T12:00:00Z' }] })));
    render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={carrinho} etapaInicial="revisao"><EtapaRevisao /></EstadoCheckoutProvider>);
    await screen.findByText('Teclado Mecânico'); await user.click(screen.getByRole('button', { name: 'Confirmar Pedido' }));
    const a1 = await screen.findByRole('alert'); expect(a1).toHaveTextContent(/Teclado Mecânico.*esgotado/i); expect(within(a1).getByRole('link', { name: 'Voltar ao Carrinho' })).toHaveAttribute('href', '/carrinho');
    modo = 'LIM'; await user.click(screen.getByRole('button', { name: 'Confirmar Pedido' }));
    const a2 = await screen.findByRole('alert'); expect(a2).toHaveTextContent(/Limite permitido:\s*3/i); expect(a2).toHaveTextContent(/Pedido #100001/); expect(within(a2).getByRole('link', { name: 'Ver Meus Pedidos' })).toHaveAttribute('href', '/pedidos');
  });

  it('reutiliza Idempotency-Key em 409 IDEMPOTENCIA_EM_ANDAMENTO e 504, e trata 403 EMAIL_NAO_VERIFICADO sem redirect', async () => {
    let n = 0;
    mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : ++n === 1 ? prob(409, 'IDEMPOTENCIA_EM_ANDAMENTO', 'Em andamento.') : n === 2 ? resJson({ message: 'Timeout' }, 504) : n === 3 ? prob(403, 'EMAIL_NAO_VERIFICADO', 'Confirme seu e-mail.') : resJson(pedidoResp('PIX'), 201)));
    const entrada = { enderecoEntregaId: ID1, formaPagamento: 'PIX' as const, parcelas: 1, revisaoHash: HASH1 };
    expect((await confirmarPedidoCheckout(entrada)).ok).toBe(false); const chave = await lerChaveIdempotencia(HASH1, storeFake()); expect(chave).toMatch(/^[0-9a-f-]{36}$/i);
    expect((await confirmarPedidoCheckout(entrada)).ok).toBe(false); expect(await lerChaveIdempotencia(HASH1, storeFake())).toBe(chave);
    const r3 = await confirmarPedidoCheckout(entrada); expect(r3.ok).toBe(false); if (!r3.ok) { expect(r3.codigo).toBe('EMAIL_NAO_VERIFICADO'); expect(r3.acao).toEqual({ tipo: 'redirecionar', destino: '/verificar-email?pendente=1' }); }
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect((await confirmarPedidoCheckout(entrada)).ok).toBe(true); expect(await lerChaveIdempotencia(HASH1, storeFake())).toBeNull();
    expect(mocks.fetch.mock.calls.filter(([u]) => String(u).endsWith('/pedidos')).map(([, init]) => new Headers(init?.headers as HeadersInit).get('idempotency-key'))).toEqual([chave, chave, chave, chave]);
  });
});
