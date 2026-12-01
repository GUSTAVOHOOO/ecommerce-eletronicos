import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { revisarPedidoCheckout, type RevisaoPedidoSaida, type RevisarPedidoCheckoutEntrada } from '@/app/(loja)/checkout/actions';
import { EstadoCheckoutProvider, useCheckout } from '@/components/checkout/EstadoCheckout';
import { EtapaRevisao } from '@/components/checkout/EtapaRevisao';
import { lerChaveIdempotencia } from '@/lib/idempotencia';
import type { EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';
import type { CarrinhoSaida } from '@/lib/schemas/carrinho';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false, COOKIE_SECRET: 'a'.repeat(64) }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { mocks.jar.set(n, v); } }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));

const ID1 = '123e4567-e89b-42d3-a456-426614174001', ID2 = '123e4567-e89b-42d3-a456-426614174002', HASH1 = 'a'.repeat(64), HASH2 = 'b'.repeat(64);
const cliente = { id: ID1, papel: 'CLIENTE', nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const endereco: EnderecoEntrega = { id: ID1, apelido: 'Casa', destinatario: 'Ana Souza', cep: '01310200', logradouro: 'Av. Paulista', numero: '1578', complemento: 'Apto 42', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', padrao: true };
const carrinho: CarrinhoSaida = { id: ID1, tokenVisitante: null, subtotalCentavos: 60000, descontoCupomCentavos: 5000, cupomAplicado: 'VOLT50', freteSimulado: null, totalEstimadoCentavos: 57490, avisos: [], itens: [{ produtoId: ID2, produtoNome: 'Teclado Mecânico', produtoSlug: 'teclado', imagemPrincipalUrl: null, quantidade: 2, precoAnteriorCentavos: 30000, precoAtualCentavos: 30000, precoAlterado: false, subtotalCentavos: 60000, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }] };
const fazerRevisao = (revisaoHash = HASH1): RevisaoPedidoSaida => ({
  revisaoHash, formaPagamento: 'CARTAO_CREDITO', parcelas: 3, subtotalCentavos: 60000, descontoCupomCentavos: 5000, cupomCodigo: 'VOLT50', freteCentavos: 2490, freteGratis: false, totalCentavos: 57490, pesoTotalGramas: 900, regiaoFreteDigito: '0', prazoEntregaDiasUteis: 2,
  opcoesParcelamento: [{ parcelas: 1, valorParcelaCentavos: 57490, valorPrimeiraParcelaCentavos: 57490, totalCentavos: 57490 }, { parcelas: 3, valorParcelaCentavos: 19163, valorPrimeiraParcelaCentavos: 19164, totalCentavos: 57490 }],
  enderecoEntrega: { destinatario: 'Ana Souza', cep: '01310200', logradouro: 'Av. Paulista', numero: '1578', complemento: 'Apto 42', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' },
  itens: [{ produtoId: ID2, produtoNome: 'Teclado Mecânico', produtoMarca: 'Volt', quantidade: 2, precoUnitarioOriginalCentavos: 30000, precoUnitarioCentavos: 30000, promocaoId: null, descontoCupomCentavos: 5000, totalCentavos: 55000, pesoUnitarioGramas: 450 }],
});
const resJson = (body: unknown, status = 200, tipo = 'application/json') => new Response(JSON.stringify(body), { status, headers: { 'content-type': tipo } });
const prob = (status: number, codigo: string, detail: string) => resJson({ type: 'about:blank', title: codigo, status, detail, instance: '/v1/pedidos/revisao', correlationId: 'cid-1', codigo, erros: [] }, status, 'application/problem+json');
const storeFake = () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) });

function Palco({ onConfirmar, onCtx }: { onConfirmar?: () => void; onCtx?: (c: ReturnType<typeof useCheckout>) => void }) {
  const ctx = useCheckout(); onCtx?.(ctx);
  if (ctx.etapa === 'pagamento') return <button type="button" onClick={() => { ctx.definirPagamento({ formaPagamento: 'CARTAO_CREDITO', parcelas: 3, cartao: { numero: '4532015112830366', nome: 'ANA SOUZA', validade: '12/30', cvv: '321' } }); ctx.irParaEtapa('revisao'); }}>Ir para Revisão</button>;
  return ctx.etapa === 'revisao' ? <EtapaRevisao onConfirmar={onConfirmar} /> : <p data-testid="etapa-atual">{ctx.etapa}</p>;
}

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-cliente'); window.history.replaceState(null, '', '/checkout?etapa=pagamento'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('revisarPedidoCheckout e EtapaRevisao (M2-14)', () => {
  it('envia corpo sem dados de cartão, gera/renova Idempotency-Key em cookie pelo revisaoHash e não a expõe no retorno', async () => {
    let hashAtual = HASH1; mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : resJson(fazerRevisao(hashAtual))));
    const entrada = { enderecoEntregaId: ID1, formaPagamento: 'CARTAO_CREDITO', parcelas: 3, cupomCodigo: 'VOLT50', cartao: { numero: '4532015112830366', cvv: '321' } } as unknown as RevisarPedidoCheckoutEntrada;
    const r1 = await revisarPedidoCheckout(entrada); expect(r1.ok).toBe(true);
    const chamada = mocks.fetch.mock.calls.find(([u]) => String(u).endsWith('/pedidos/revisao'));
    expect(new Headers(chamada?.[1]?.headers as HeadersInit).get('authorization')).toBe('Bearer jwt-cliente');
    const corpo = JSON.parse(String(chamada?.[1]?.body)) as Record<string, unknown>;
    expect(corpo).toEqual({ enderecoEntregaId: ID1, formaPagamento: 'CARTAO_CREDITO', parcelas: 3, cupomCodigo: 'VOLT50' });
    expect(JSON.stringify(corpo)).not.toMatch(/4532|0366|321|"cartao"|cvv|validade/i);
    const chave1 = await lerChaveIdempotencia(HASH1, storeFake());
    expect(chave1).toMatch(/^[0-9a-f-]{36}$/i); expect(JSON.stringify(r1)).not.toContain(chave1!);
    await revisarPedidoCheckout(entrada); expect(await lerChaveIdempotencia(HASH1, storeFake())).toBe(chave1);
    hashAtual = HASH2; await revisarPedidoCheckout(entrada);
    const chave2 = await lerChaveIdempotencia(HASH2, storeFake()); expect(chave2).toMatch(/^[0-9a-f-]{36}$/i); expect(chave2).not.toBe(chave1);
  });

  it('mapeia erros do contrato (409 ESTOQUE_INSUFICIENTE, 422 cupom e 403 e-mail) por lib/erros-api.ts', async () => {
    const casos: Array<[number, string, string, RegExp, string?]> = [[409, 'ESTOQUE_INSUFICIENTE', 'Sem estoque', /quantidade disponível mudou/i], [422, 'CUPOM_INVALIDO', 'Cupom expirado.', /Cupom expirado/i], [403, 'EMAIL_NAO_VERIFICADO', 'E-mail não verificado.', /Confirme seu e-mail/i, '/verificar-email?pendente=1']];
    for (const [status, codigo, detail, padrao, destino] of casos) {
      mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : prob(status, codigo, detail)));
      const res = await revisarPedidoCheckout({ enderecoEntregaId: ID1, formaPagamento: 'PIX', cupomCodigo: 'VOLT50' });
      expect(res.ok).toBe(false); if (!res.ok) { expect(res.codigo).toBe(codigo); expect(res.erro).toMatch(padrao); if (destino) expect(res.acao).toEqual({ tipo: 'redirecionar', destino }); }
    }
  });

  it('desabilita Confirmar durante carregamento, exibe valores e cartão mascarado, habilita quando pronto e Alterar volta às etapas 2/3', async () => {
    const user = userEvent.setup(), onConfirmar = vi.fn(), estado = { atual: null as ReturnType<typeof useCheckout> | null };
    let resolver!: (r: Response) => void;
    mocks.fetch.mockImplementation((url: string) => (url.endsWith('/conta') ? Promise.resolve(resJson(cliente)) : new Promise<Response>((r) => { resolver = r; })));
    const { container } = render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={carrinho} etapaInicial="pagamento"><Palco onConfirmar={onConfirmar} onCtx={(c) => { estado.atual = c; }} /></EstadoCheckoutProvider>);
    await user.click(screen.getByRole('button', { name: 'Ir para Revisão' }));
    const statusCarregando = screen.getByRole('status');
    expect(statusCarregando).toHaveTextContent(/Calculando revisão do pedido/i);
    const btnConfirmar = screen.getByRole('button', { name: 'Confirmar Pedido' });
    expect(btnConfirmar).toBeDisabled();
    expect(btnConfirmar).toHaveAttribute('aria-disabled', 'true');
    expect(btnConfirmar).toHaveAttribute('aria-busy', 'true');
    expect(btnConfirmar).toHaveAttribute('aria-describedby', statusCarregando.id);
    resolver(resJson(fazerRevisao(HASH1)));
    const secao = await screen.findByRole('region', { name: '4. Revisão do Pedido' });
    expect(await within(secao).findByText('Teclado Mecânico')).toBeInTheDocument();
    expect(btnConfirmar).toBeEnabled();
    expect(btnConfirmar).toHaveAttribute('aria-disabled', 'false');
    expect(btnConfirmar).toHaveAttribute('aria-busy', 'false');
    expect(within(secao).getByText(/Qtd\.: 2.*R\$\s*300,00/)).toBeInTheDocument(); expect(within(secao).getByText(/^R\$\s*550,00$/)).toBeInTheDocument();
    expect(within(secao).getByText(/Av\. Paulista, 1578, Apto 42/)).toBeInTheDocument(); expect(within(secao).getByText(/Cartão de crédito \(Visa · final 0366\)/)).toBeInTheDocument();
    expect(within(secao).getByText(/3x de R\$\s*191,63 sem juros.*1ª parcela R\$\s*191,64/)).toBeInTheDocument();
    expect(within(secao).getByText(/^R\$\s*600,00$/)).toBeInTheDocument(); expect(within(secao).getByText(/^-R\$\s*50,00$/)).toBeInTheDocument();
    expect(within(secao).getByText(/^R\$\s*24,90$/)).toBeInTheDocument(); expect(within(secao).getByText(/^R\$\s*574,90$/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/4532015112830366|4532 0151|321/); expect(estado.atual?.revisao?.revisaoHash).toBe(HASH1);
    await user.click(btnConfirmar); expect(onConfirmar).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /Alterar forma de pagamento/i })); expect(screen.getByRole('button', { name: 'Ir para Revisão' })).toBeInTheDocument();
    mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : resJson(fazerRevisao(HASH1))));
    await user.click(screen.getByRole('button', { name: 'Ir para Revisão' })); await screen.findByText('Teclado Mecânico');
    await user.click(screen.getByRole('button', { name: /Alterar endereço de entrega/i })); expect(screen.getByTestId('etapa-atual')).toHaveTextContent('endereco');
  });

  it('exibe erro acessível, mantém Confirmar desabilitado no erro e permite tentar de novo até carregar a revisão', async () => {
    const user = userEvent.setup(); let tentativa = 0;
    mocks.fetch.mockImplementation(async (url: string) => (url.endsWith('/conta') ? resJson(cliente) : ++tentativa === 1 ? prob(409, 'ESTOQUE_INSUFICIENTE', 'Sem estoque') : resJson(fazerRevisao(HASH1))));
    render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={carrinho} etapaInicial="revisao"><EtapaRevisao /></EstadoCheckoutProvider>);
    expect(await screen.findByRole('alert')).toHaveTextContent(/quantidade disponível mudou/i);
    const btnConfirmar = screen.getByRole('button', { name: 'Confirmar Pedido' });
    expect(btnConfirmar).toBeDisabled();
    expect(btnConfirmar).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Teclado Mecânico')).toBeInTheDocument();
    expect(btnConfirmar).toBeEnabled();
  });
});
