import { describe, expect, it } from '@jest/globals';
import { ErroGatewayPagamento } from './gateway-pagamento.js';
import type { EntradaGatewayPagamento } from './gateway-pagamento.js';
import { GatewayPagamentoSimulado, TTL_TIMEOUT_SIMULADO_MS } from './gateway-simulado.js';

const agora = new Date('2026-11-15T23:59:00Z');
const base = { pedidoId: 'pedido-1', idempotencyKey: 'chave-1', valorCentavos: 1234, prazoPagamentoEm: new Date('2026-12-01T00:00:00Z') };
const cartao = (numero: string): EntradaGatewayPagamento => ({ ...base, forma: 'CARTAO_CREDITO', parcelas: 1,
  cartao: { numero, nomeTitular: 'Pessoa Teste', validadeMes: 11, validadeAno: 2026, cvv: '987' } });
const gateway = () => new GatewayPagamentoSimulado(() => agora);

describe('GatewayPagamentoSimulado', () => {
  it.each([
    ['4242424242424242', 'VISA', '4242'], ['5555555555554444', 'MASTERCARD', '4444'],
  ])('aprova %s', (numero, bandeira, ultimos4) => {
    expect(gateway().criarTentativa(cartao(numero))).toMatchObject({ status: 'APROVADO', cartaoBandeira: bandeira, cartaoUltimos4: ultimos4, aprovadoEm: agora });
  });
  it.each([
    ['4000000000000002', 'Saldo insuficiente', 'VISA', '0002'],
    ['5100000000000008', 'Cartão bloqueado pelo emissor', 'MASTERCARD', '0008'],
    ['4000000000009995', 'Cartão vencido ou dados inválidos', 'VISA', '9995'],
    ['4111111111111111', 'Cartão não reconhecido no ambiente de testes', 'VISA', '1111'],
  ])('recusa %s com motivo exato', (numero, motivoRecusa, cartaoBandeira, cartaoUltimos4) => {
    expect(gateway().criarTentativa(cartao(numero))).toMatchObject({ status: 'RECUSADO', motivoRecusa, cartaoBandeira, cartaoUltimos4 });
  });
  it('valida Luhn, comprimento, CVV e validade pelo mês UTC', () => {
    const g = gateway();
    const entrada = cartao('4242424242424242');
    if (entrada.forma !== 'CARTAO_CREDITO') throw new Error('teste');
    for (const alteracao of [
      { numero: '4242424242424243' }, { numero: '123' }, { cvv: '12' },
      { validadeMes: 10 }, { validadeMes: 13 }, { validadeAno: 2025 }, { validadeAno: 2100 },
    ]) {
      expect(() => g.criarTentativa({ ...entrada, cartao: { ...entrada.cartao, ...alteracao } })).toThrow(ErroGatewayPagamento);
    }
    expect(g.criarTentativa(entrada).status).toBe('APROVADO');
    expect(g.criarTentativa({ ...entrada, cartao: { ...entrada.cartao, validadeMes: 1, validadeAno: 2027 } }).status).toBe('APROVADO');
  });
  it('simula timeout por pedido e chave, retenta e expira estado após TTL', () => {
    let tempo = agora.getTime();
    const g = new GatewayPagamentoSimulado(() => new Date(tempo));
    const entrada = { ...cartao('4000000000000069'), prazoPagamentoEm: new Date(tempo + TTL_TIMEOUT_SIMULADO_MS * 2) };
    expect(() => g.criarTentativa(entrada)).toThrow('GATEWAY_TIMEOUT');
    const aprovado = g.criarTentativa(entrada);
    expect(aprovado.status).toBe('APROVADO');
    expect(g.criarTentativa(entrada).referenciaExterna).toBe(aprovado.referenciaExterna);
    expect(() => g.criarTentativa({ ...entrada, pedidoId: 'pedido-2' })).toThrow('GATEWAY_TIMEOUT');
    expect(() => g.criarTentativa({ ...entrada, idempotencyKey: 'outra' })).toThrow('GATEWAY_TIMEOUT');
    tempo += TTL_TIMEOUT_SIMULADO_MS;
    expect(() => g.criarTentativa(entrada)).toThrow('GATEWAY_TIMEOUT');
  });
  it.each(['PIX', 'BOLETO'] as const)('emite %s pendente com prazo original e dados de sandbox', (forma) => {
    const g = gateway();
    const entrada = { ...base, forma };
    const resultado = g.criarTentativa(entrada);
    expect(resultado).toMatchObject({ forma, status: 'PENDENTE', expiraEm: base.prazoPagamentoEm });
    expect(resultado.forma === 'PIX' ? resultado.pixCopiaECola : resultado.forma === 'BOLETO' ? resultado.boletoLinhaDigitavel : '').toContain('sandbox_');
    expect(g.criarTentativa(entrada)).toEqual(resultado);
    expect(() => g.criarTentativa({ ...entrada, prazoPagamentoEm: agora })).toThrow('VALIDACAO_ENTRADA');
  });
  it('não expõe dados sensíveis em respostas, erros ou estado de retentativa', () => {
    const g = gateway();
    const entrada = cartao('4000000000000069');
    let erro: unknown;
    try { g.criarTentativa(entrada); } catch (e) { erro = e; }
    const resposta = g.criarTentativa(entrada);
    const serializado = JSON.stringify([resposta, erro, [...(g as unknown as { timeouts: Map<string, number> }).timeouts]]);
    for (const segredo of ['4000000000000069', '987', 'Pessoa Teste']) expect(serializado).not.toContain(segredo);
    const invalido = cartao('4242424242424243');
    try { g.criarTentativa(invalido); } catch (e) { erro = e; }
    expect(String(erro)).not.toContain('4242424242424243');
  });
});
