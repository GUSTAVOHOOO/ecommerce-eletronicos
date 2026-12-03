import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EstadoCheckoutProvider, useCheckout } from '@/components/checkout/EstadoCheckout';
import { calcularOpcoesParcelamento, EtapaPagamento } from '@/components/checkout/EtapaPagamento';
import type { EnderecoEntrega } from '@/app/(cliente)/enderecos/lista-enderecos';
import type { CarrinhoSaida } from '@/lib/schemas/carrinho';

vi.mock('@/app/(loja)/checkout/actions', () => ({ simularFreteCheckout: vi.fn() }));
const ID1 = '123e4567-e89b-42d3-a456-426614174001';
const endereco: EnderecoEntrega = { id: ID1, apelido: 'Casa', destinatario: 'Ana Souza', cep: '01310200', logradouro: 'Av. Paulista', numero: '1578', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', padrao: true };
const criarCarrinho = (total = 100001): CarrinhoSaida => ({
  id: ID1, tokenVisitante: null, subtotalCentavos: total, descontoCupomCentavos: 0, cupomAplicado: null,
  freteSimulado: { cep: '01310200', regiaoFreteDigito: '0', pesoTotalGramas: 350, valorCentavos: 0, freteGratis: true, prazoEntregaDiasUteis: 2, faltaParaFreteGratisCentavos: 0 },
  totalEstimadoCentavos: total, avisos: [],
  itens: [{ produtoId: ID1, produtoNome: 'Teclado Mecânico', produtoSlug: 'teclado', imagemPrincipalUrl: null, quantidade: 1, precoAnteriorCentavos: total, precoAtualCentavos: total, precoAlterado: false, subtotalCentavos: total, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }],
});

function Palco({ onEstado }: { onEstado?: (e: ReturnType<typeof useCheckout>) => void }) {
  const ctx = useCheckout(); onEstado?.(ctx);
  if (ctx.etapa === 'pagamento') return <EtapaPagamento />;
  return <div><p data-testid="etapa">{ctx.etapa}</p><p data-testid="resumo">{ctx.formaPagamento}:{ctx.parcelas}</p><button type="button" onClick={() => ctx.irParaEtapa('pagamento')}>Voltar ao Pagamento</button></div>;
}

const renderEtapa = (total = 100001, onEstado?: (e: ReturnType<typeof useCheckout>) => void) =>
  render(<EstadoCheckoutProvider enderecosIniciais={[endereco]} carrinhoInicial={criarCarrinho(total)} etapaInicial="pagamento"><Palco onEstado={onEstado} /></EstadoCheckoutProvider>);

beforeEach(() => { window.history.replaceState(null, '', '/checkout?etapa=pagamento'); window.localStorage.clear(); window.sessionStorage.clear(); document.cookie = ''; });

describe('EtapaPagamento (M2-13)', () => {
  it('seleciona PIX e Boleto no radiogroup, valida textos e navega entre etapas', async () => {
    const user = userEvent.setup(); renderEtapa(103880);
    expect(within(screen.getByRole('radiogroup', { name: /forma de pagamento/i })).getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /PIX/i })).toBeChecked();
    expect(screen.getByText(/QR Code e o código copia-e-cola com prazo de 30 minutos/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar para Revisão' }));
    expect(screen.getByTestId('etapa')).toHaveTextContent('revisao'); expect(screen.getByTestId('resumo')).toHaveTextContent('PIX:1');
    await user.click(screen.getByRole('button', { name: 'Voltar ao Pagamento' }));
    await user.click(screen.getByRole('radio', { name: /Boleto/i }));
    expect(screen.getByText(/não é possível trocar para PIX ou cartão/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar para Revisão' }));
    expect(screen.getByTestId('resumo')).toHaveTextContent('BOLETO:1');
    await user.click(screen.getByRole('button', { name: 'Voltar ao Pagamento' }));
    expect(screen.getByRole('radio', { name: /Boleto/i })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByTestId('etapa')).toHaveTextContent('endereco');
  });

  it('mascara cartão de 4 em 4, detecta bandeira e bloqueia Luhn inválido e validade vencida com foco', async () => {
    const user = userEvent.setup(); renderEtapa(100001);
    await user.click(screen.getByRole('radio', { name: /Cartão de crédito/i }));
    const num = screen.getByLabelText(/Número do cartão/i), nome = screen.getByLabelText(/Nome impresso no cartão/i), val = screen.getByLabelText(/Validade/i), cvv = screen.getByLabelText(/CVV/i);
    expect(num).toHaveAttribute('autocomplete', 'cc-number'); expect(nome).toHaveAttribute('autocomplete', 'cc-name');
    expect(val).toHaveAttribute('autocomplete', 'cc-exp'); expect(cvv).toHaveAttribute('autocomplete', 'cc-csc');
    await user.type(num, '4242424242424243'); expect(num).toHaveValue('4242 4242 4242 4243'); expect(screen.getByText('Bandeira: Visa')).toBeInTheDocument();
    await user.click(nome); await user.paste('ANA SOUZA'); await user.type(val, '1230'); await user.type(cvv, '123'); expect(val).toHaveValue('12/30');
    await user.click(screen.getByRole('button', { name: 'Continuar para Revisão' }));
    const erroNum = await screen.findByText('Informe um número de cartão válido.');
    expect(erroNum).toHaveAttribute('role', 'alert'); expect(num).toHaveAttribute('aria-invalid', 'true');
    expect(num.getAttribute('aria-describedby')).toContain(erroNum.id);
    await waitFor(() => expect(num).toHaveFocus()); expect(screen.queryByTestId('etapa')).not.toBeInTheDocument();
    await user.clear(num); await user.paste('5555555555554444'); expect(screen.getByText('Bandeira: Mastercard')).toBeInTheDocument();
    await user.clear(val); await user.paste('0120');
    await user.click(screen.getByRole('button', { name: 'Continuar para Revisão' }));
    const erroVal = await screen.findByText('Este cartão está vencido.');
    expect(val).toHaveAttribute('aria-describedby', erroVal.id);
    await waitFor(() => expect(val).toHaveFocus()); expect(screen.queryByTestId('etapa')).not.toBeInTheDocument();
  }, 15_000);

  it('soma parcelas exatamente ao total, preserva cartão ao voltar e não vaza número em atributo/URL', async () => {
    for (const total of [3500, 10001, 100001, 103880]) {
      const ops = calcularOpcoesParcelamento(total);
      expect(ops.length).toBeGreaterThanOrEqual(1); expect(ops.length).toBeLessThanOrEqual(12);
      for (const op of ops) { expect(op.valorPrimeiraParcelaCentavos + op.valorParcelaCentavos * (op.parcelas - 1)).toBe(total); if (op.parcelas > 1) expect(op.valorParcelaCentavos).toBeGreaterThanOrEqual(5000); }
    }
    const user = userEvent.setup();
    const spies = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const estado = { atual: null as ReturnType<typeof useCheckout> | null };
    const { container } = renderEtapa(100001, (c) => { estado.atual = c; });
    await user.click(screen.getByRole('radio', { name: /Cartão de crédito/i }));
    const sel = screen.getByLabelText(/Parcelamento/i);
    expect(within(sel).getAllByRole('option')).toHaveLength(12);
    expect(within(sel).getByRole('option', { name: /3x de R\$\s*333,33.*1ª parcela R\$\s*333,35/i })).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Número do cartão/i)); await user.paste('4532015112830366');
    await user.click(screen.getByLabelText(/Nome impresso no cartão/i)); await user.paste('ANA BEATRIZ SOUZA');
    await user.click(screen.getByLabelText(/Validade/i)); await user.paste('1230');
    await user.click(screen.getByLabelText(/CVV/i)); await user.paste('321');
    await user.selectOptions(sel, '3'); await user.click(screen.getByRole('button', { name: 'Continuar para Revisão' }));
    expect(await screen.findByTestId('etapa')).toHaveTextContent('revisao');
    expect(estado.atual?.cartao).toEqual({ numero: '4532015112830366', nome: 'ANA BEATRIZ SOUZA', validade: '12/30', cvv: '321' });
    expect(estado.atual?.parcelas).toBe(3);
    await user.click(screen.getByRole('button', { name: 'Voltar ao Pagamento' }));
    expect(screen.getByLabelText(/Número do cartão/i)).toHaveValue('4532 0151 1283 0366');
    expect(screen.getByLabelText(/Nome impresso no cartão/i)).toHaveValue('ANA BEATRIZ SOUZA');
    expect(screen.getByLabelText(/Validade/i)).toHaveValue('12/30'); expect(screen.getByLabelText(/CVV/i)).toHaveValue('321');
    expect(screen.getByLabelText(/Parcelamento/i)).toHaveValue('3');
    for (const el of container.querySelectorAll('*')) for (const attr of Array.from(el.attributes)) expect(attr.value).not.toMatch(/4532015112830366|4532 0151 1283 0366|0366/);
    expect(window.location.href).not.toMatch(/4532|0366|321|cartao/i);
    expect(window.localStorage.length).toBe(0); expect(window.sessionStorage.length).toBe(0); expect(document.cookie).not.toMatch(/4532|0366|321/);
    for (const spy of spies) { expect(JSON.stringify(spy.mock.calls)).not.toMatch(/4532|0366|321/); spy.mockRestore(); }
  }, 15_000);
});
