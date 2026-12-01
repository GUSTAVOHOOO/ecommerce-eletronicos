import { describe, expect, it } from 'vitest';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularCarrinho } from '@/e2e/mocks/stub-carrinho.mjs';
import { manipularPagamentos } from '@/e2e/mocks/stub-pagamentos.mjs';
import { manipularPedidos } from '@/e2e/mocks/stub-pedidos.mjs';
import {
  analisarArgumentos,
  formatarSaida,
  interpretarEntrada,
  resolverUrlStub,
} from '@/scripts/dar-baixa-pagamento.mjs';

const PEDIDO_UUID = '90000000-0000-4000-8000-000000000001';
const PAGAMENTO_UUID = '90000000-0000-4000-8000-000000000002';

describe('dar-baixa-pagamento', () => {
  it('interpreta os 4 formatos de entrada e rejeita entradas invalidas', () => {
    expect(interpretarEntrada(`http://127.0.0.1:3000/pedidos/${PEDIDO_UUID}`)).toEqual({
      origem: 'link',
      payloads: [{ pedidoId: PEDIDO_UUID }],
    });
    expect(interpretarEntrada(`http://127.0.0.1:3000/admin/pedidos/${PEDIDO_UUID}?tab=resumo`)).toEqual({
      origem: 'link',
      payloads: [{ pedidoId: PEDIDO_UUID }],
    });
    expect(interpretarEntrada(`/operacao/pedidos/${PEDIDO_UUID}`)).toEqual({
      origem: 'link',
      payloads: [{ pedidoId: PEDIDO_UUID }],
    });
    expect(interpretarEntrada(`http://127.0.0.1:3000/checkout/${PEDIDO_UUID}/pagamento`)).toEqual({
      origem: 'link',
      payloads: [{ pedidoId: PEDIDO_UUID }],
    });

    expect(interpretarEntrada('100001')).toEqual({
      origem: 'numero',
      numeroPedido: 100001,
      payloads: [{ numeroPedido: 100001 }],
    });
    expect(interpretarEntrada('#100001')).toEqual({
      origem: 'numero',
      numeroPedido: 100001,
      payloads: [{ numeroPedido: 100001 }],
    });

    expect(interpretarEntrada(PAGAMENTO_UUID.toUpperCase())).toEqual({
      origem: 'uuid',
      payloads: [{ pedidoId: PAGAMENTO_UUID }, { pagamentoId: PAGAMENTO_UUID }],
    });

    expect(interpretarEntrada('')).toBeNull();
    expect(interpretarEntrada('abc')).toBeNull();
    expect(interpretarEntrada('#0')).toBeNull();
    expect(interpretarEntrada('http://127.0.0.1:3000/produtos/notebook')).toBeNull();
    expect(interpretarEntrada('BR.GOV.BCB.PIX0136nao-uuid')).toBeNull();
  });

  it('extrai pagamentoId do PIX copia e cola real gerado pelo stub', () => {
    const estado = criarEstadoInicialMarco1();
    const baseMs = Date.UTC(2026, 10, 30, 12, 0, 0);
    estado.sessoes.set('s-1', { id: 's-1', usuarioId: FIXTURE_IDS.usuarios.clienteA, revogada: false });
    estado.accessTokens.set('tok', { sessaoId: 's-1', usuarioId: FIXTURE_IDS.usuarios.clienteA, expiraEmMs: baseMs + 60_000 });
    const headers = { authorization: 'Bearer tok' };

    manipularCarrinho({ metodo: 'POST', caminho: '/carrinho/itens', headers, corpo: { produtoId: FIXTURE_IDS.produtos.hubUsbC, quantidade: 1 }, estado, agoraMs: baseMs });
    const rev = manipularPedidos({ metodo: 'POST', caminho: '/pedidos/revisao', headers, corpo: { enderecoEntregaId: FIXTURE_IDS.enderecos.clienteACasa, formaPagamento: 'PIX' }, estado, agoraMs: baseMs }) as { corpo: { revisaoHash: string } };
    const ped = manipularPedidos({ metodo: 'POST', caminho: '/pedidos', headers: { ...headers, 'Idempotency-Key': '11111111-1111-4111-8111-111111111111' }, corpo: { enderecoEntregaId: FIXTURE_IDS.enderecos.clienteACasa, formaPagamento: 'PIX', revisaoHash: rev.corpo.revisaoHash }, estado, agoraMs: baseMs }) as { corpo: { id: string } };
    const pag = manipularPagamentos({ metodo: 'POST', caminho: `/pedidos/${ped.corpo.id}/pagamentos`, headers: { ...headers, 'Idempotency-Key': '22222222-2222-4222-8222-222222222222' }, corpo: { forma: 'PIX' }, estado, agoraMs: baseMs }) as { corpo: { id: string; pixCopiaECola: string } };

    expect(interpretarEntrada(pag.corpo.pixCopiaECola)).toEqual({
      origem: 'pix',
      payloads: [{ pagamentoId: pag.corpo.id }],
    });
  });

  it('analisa flags CLI, resolve URL do stub e formata saida normal e duplicada', () => {
    expect(analisarArgumentos([])).toEqual({ ajuda: true });
    expect(analisarArgumentos(['--', '#100001'])).toMatchObject({ ajuda: false, tipo: 'PAGAMENTO_APROVADO' });
    expect(analisarArgumentos(['#100001', '--recusar', 'Saldo insuficiente'])).toMatchObject({
      ajuda: false,
      tipo: 'PAGAMENTO_RECUSADO',
      motivo: 'Saldo insuficiente',
    });
    expect(analisarArgumentos(['#100001', '--expirar'])).toMatchObject({ ajuda: false, tipo: 'PAGAMENTO_EXPIRADO' });
    expect(analisarArgumentos(['#100001', '--recusar', '--expirar']).erro).toBeTruthy();
    expect(analisarArgumentos(['entrada-invalida']).erro).toBeTruthy();

    expect(resolverUrlStub({ STUB_CONTROL_URL: 'http://127.0.0.1:5005/', STUB_API_URL: 'http://127.0.0.1:5003' })).toBe('http://127.0.0.1:5005');
    expect(resolverUrlStub({ STUB_API_URL: 'http://127.0.0.1:5003' })).toBe('http://127.0.0.1:5003');
    expect(resolverUrlStub({})).toBe('http://127.0.0.1:4011');

    expect(formatarSaida({ pedidoId: PEDIDO_UUID, statusPagamento: 'APROVADO', statusPedido: 'PAGO', evento: { numeroPedido: 100001 } })).toBe(
      'Pedido #100001: pagamento APROVADO, pedido agora PAGO.',
    );
    expect(formatarSaida({ duplicado: true, pedidoId: PEDIDO_UUID, statusPagamento: 'APROVADO', statusPedido: 'PAGO' }, 100001)).toBe(
      'Pedido #100001: pagamento APROVADO (ja estava aprovado), pedido PAGO.',
    );
  });
});
