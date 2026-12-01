import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularCarrinho } from '@/e2e/mocks/stub-carrinho.mjs';
import { manipularNotificacoes } from '@/e2e/mocks/stub-m3-notificacoes.mjs';
import { manipularPedidos } from '@/e2e/mocks/stub-pedidos.mjs';
import { abrirStreamSse, manipularPagamentos } from '@/e2e/mocks/stub-pagamentos.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const P = FIXTURE_IDS.produtos, E = FIXTURE_IDS.enderecos, U = FIXTURE_IDS.usuarios, BASE_MS = Date.UTC(2026, 10, 30, 12, 0, 0);
const K1 = '11111111-1111-4111-8111-111111111111', K2 = '22222222-2222-4222-8222-222222222222', K3 = '33333333-3333-4333-8333-333333333333', K4 = '44444444-4444-4444-8444-444444444444', K5 = '55555555-5555-4555-8555-555555555555';
const pagar = <T>(args: Parameters<typeof manipularPagamentos>[0]) => manipularPagamentos(args) as { status: number; corpo: T; headers?: Record<string, string> } | null;
const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: BASE_MS + 3600_000 }), { authorization: `Bearer ${tok}` });
const cartao = (numero: string) => ({ numero, nomeTitular: 'MARIA SILVA', validadeMes: 12, validadeAno: 2030, cvv: '123' });
const criarPedido = (estado: Estado, headers: Record<string, string>, formaPagamento: 'PIX' | 'CARTAO_CREDITO' | 'BOLETO', key: string) => {
  manipularCarrinho({ metodo: 'POST', caminho: '/carrinho/itens', headers, corpo: { produtoId: P.hubUsbC, quantidade: 1 }, estado, agoraMs: BASE_MS });
  const rev = manipularPedidos({ metodo: 'POST', caminho: '/pedidos/revisao', headers, corpo: { enderecoEntregaId: E.clienteACasa, formaPagamento }, estado, agoraMs: BASE_MS }) as { corpo: S['RevisaoPedidoSaida'] };
  return (manipularPedidos({ metodo: 'POST', caminho: '/pedidos', headers: { ...headers, 'Idempotency-Key': key }, corpo: { enderecoEntregaId: E.clienteACasa, formaPagamento, revisaoHash: rev.corpo.revisaoHash }, estado, agoraMs: BASE_MS }) as { corpo: S['PedidoDetalheSaida'] }).corpo;
};
const criarMockSse = (headers: Record<string, string>) => {
  const req = Object.assign(new EventEmitter(), { headers }), res = new EventEmitter(), chunks: string[] = [];
  let status = 0, respHeaders: Record<string, string> = {}, flushed = false;
  const stream = Object.assign(res, { writableEnded: false, writeHead: (s: number, h: Record<string, string>) => { status = s; respHeaders = h; }, flushHeaders: () => { flushed = true; }, write: (c: string) => { chunks.push(c); }, end: () => { stream.writableEnded = true; res.emit('close'); } });
  return { req, res: stream, chunks, getStatus: () => status, getHeaders: () => respHeaders, foiFlushed: () => flushed };
};

describe('stub-pagamentos', () => {
  it('cria PIX com expiraEm 30 min, reutiliza PIX pendente, lista/detalha e isola outro cliente (404)', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b'), ped = criarPedido(estado, a, 'PIX', K1);
    expect(pagar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/pagamentos`, headers: a, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS })?.corpo.codigo).toBe('IDEMPOTENCY_KEY_AUSENTE');
    const p1 = pagar<S['PagamentoSaida']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K2 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS });
    const p2 = pagar<S['PagamentoSaida']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K3 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS + 60_000 });
    expect([p1?.status, p1?.corpo.status, p1?.corpo.expiraEm, p2?.corpo.id, p2?.corpo.pixCopiaECola]).toEqual([201, 'PENDENTE', new Date(BASE_MS + 30 * 60_000).toISOString(), p1?.corpo.id, p1?.corpo.pixCopiaECola]);
    expect(p1?.corpo.pixCopiaECola).toContain('BR.GOV.BCB.PIX');
    expect([pagar<S['ListaPagamentosSaida']>({ metodo: 'GET', caminho: `/pedidos/${ped.id}/pagamentos`, headers: a, estado, agoraMs: BASE_MS })?.corpo.itens.length, pagar<S['PagamentoSaida']>({ metodo: 'GET', caminho: `/pedidos/${ped.id}/pagamentos/${p1?.corpo.id}`, headers: a, estado, agoraMs: BASE_MS })?.corpo.id]).toEqual([1, p1?.corpo.id]);
    expect([pagar<S['Problema']>({ metodo: 'GET', caminho: `/pedidos/${ped.id}/pagamentos`, headers: b, estado, agoraMs: BASE_MS })?.status, pagar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/pagamentos`, headers: { ...b, 'Idempotency-Key': K4 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS })?.status]).toEqual([404, 404]);
  });

  it('trata cartao recusado, aprovado e timeout sem guardar numero completo nem CVV', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), p1 = criarPedido(estado, a, 'CARTAO_CREDITO', K1), p2 = criarPedido(estado, a, 'CARTAO_CREDITO', K2);
    const rec = pagar<S['PagamentoSaida']>({ metodo: 'POST', caminho: `/pedidos/${p1.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K3 }, corpo: { forma: 'CARTAO_CREDITO', parcelas: 2, cartao: cartao('4000000000000002') }, estado, agoraMs: BASE_MS });
    const apr = pagar<S['PagamentoSaida']>({ metodo: 'POST', caminho: `/pedidos/${p1.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K4 }, corpo: { forma: 'CARTAO_CREDITO', parcelas: 2, cartao: cartao('4242424242424242') }, estado, agoraMs: BASE_MS });
    const t1 = pagar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${p2.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K5 }, corpo: { forma: 'CARTAO_CREDITO', parcelas: 1, cartao: cartao('4000000000000069') }, estado, agoraMs: BASE_MS });
    const t2 = pagar<S['PagamentoSaida']>({ metodo: 'POST', caminho: `/pedidos/${p2.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K5 }, corpo: { forma: 'CARTAO_CREDITO', parcelas: 1, cartao: cartao('4000000000000069') }, estado, agoraMs: BASE_MS });
    expect([rec?.corpo.status, rec?.corpo.motivoRecusa, rec?.corpo.cartaoUltimos4, apr?.corpo.status, apr?.corpo.cartaoUltimos4, p1.status]).toEqual(['RECUSADO', 'Saldo insuficiente', '0002', 'APROVADO', '4242', 'PAGO']);
    expect([t1?.status, t2?.status, t2?.corpo.status, t2?.corpo.cartaoUltimos4, p2.status]).toEqual([504, 201, 'APROVADO', '0069', 'PAGO']);
    expect(JSON.stringify({ p1: p1.pagamentos, p2: p2.pagamentos, idemp: [...(estado as unknown as { idempotenciaPagamentos: Map<string, unknown> }).idempotenciaPagamentos.values()] })).not.toMatch(/4242424242424242|4000000000000002|4000000000000069|"cvv"/);
  });

  it('gera boleto com vencimento em 3 dias e bloqueia troca de/para boleto com 409 FORMA_PAGAMENTO_NAO_PERMITIDA', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), pedBol = criarPedido(estado, a, 'BOLETO', K1), pedPix = criarPedido(estado, a, 'PIX', K2);
    expect([pagar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${pedBol.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K3 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS })?.corpo.codigo, pagar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${pedPix.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K3 }, corpo: { forma: 'BOLETO' }, estado, agoraMs: BASE_MS })?.corpo.codigo]).toEqual(['FORMA_PAGAMENTO_NAO_PERMITIDA', 'FORMA_PAGAMENTO_NAO_PERMITIDA']);
    const bol = pagar<S['PagamentoSaida']>({ metodo: 'POST', caminho: `/pedidos/${pedBol.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K4 }, corpo: { forma: 'BOLETO' }, estado, agoraMs: BASE_MS });
    expect([bol?.status, bol?.corpo.status, bol?.corpo.expiraEm]).toEqual([201, 'PENDENTE', new Date(BASE_MS + 3 * 86400_000).toISOString()]);
    expect(bol?.corpo.boletoLinhaDigitavel).toMatch(/^\d{5}\.\d{5}/);
  });

  it('processa /__webhook, entrega SSE ao vivo, reenvia por Last-Event-ID e envia heartbeat', () => {
    vi.useFakeTimers();
    try {
      const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), p1 = criarPedido(estado, a, 'PIX', K1), p2 = criarPedido(estado, a, 'PIX', K2);
      pagar({ metodo: 'POST', caminho: `/pedidos/${p1.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K3 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS });
      pagar({ metodo: 'POST', caminho: `/pedidos/${p2.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K4 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS });
      const live = criarMockSse(a); abrirStreamSse({ req: live.req, res: live.res, estado, agoraMs: BASE_MS });
      expect([live.foiFlushed(), live.chunks]).toEqual([true, [': ok\n\n']]);
      const wh1 = pagar<{ statusPagamento: string; statusPedido: string }>({ metodo: 'POST', caminho: '/__webhook', corpo: { pedidoId: p1.id, tipo: 'PAGAMENTO_APROVADO' }, estado, agoraMs: BASE_MS });
      expect([live.getStatus(), live.getHeaders()['Content-Type'], wh1?.status, wh1?.corpo.statusPagamento, wh1?.corpo.statusPedido, p1.status]).toEqual([200, 'text/event-stream; charset=utf-8', 200, 'APROVADO', 'PAGO', 'PAGO']);
      const op = auth(estado, U.operador, 'op');
      const notifsOp = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: op, estado, agoraMs: BASE_MS }) as { status: number; corpo: S['NotificacoesPaginadasSaida'] };
      expect([notifsOp.status, notifsOp.corpo.total, notifsOp.corpo.itens[0]?.tipo, notifsOp.corpo.itens[0]?.pedidoId]).toEqual([200, 1, 'PEDIDO_PAGO', p1.id]);
      vi.advanceTimersByTime(15_000);
      expect([live.chunks[1]?.startsWith('id: 1\nevent: PEDIDO_STATUS_ALTERADO\n'), live.chunks.at(-1)]).toEqual([true, ': ping\n\n']);
      live.req.emit('close'); expect(live.res.writableEnded).toBe(true);
      pagar({ metodo: 'POST', caminho: '/__webhook', corpo: { pedidoId: p2.id, tipo: 'PAGAMENTO_EXPIRADO' }, estado, agoraMs: BASE_MS });
      const recon = criarMockSse({ ...a, 'Last-Event-ID': '1' }); abrirStreamSse({ req: recon.req, res: recon.res, estado, agoraMs: BASE_MS });
      expect([p2.status, recon.foiFlushed(), recon.chunks.length, recon.chunks[0], recon.chunks[1]?.startsWith('id: 3\nevent: PEDIDO_STATUS_ALTERADO\n'), (JSON.parse(recon.chunks[1]?.split('data: ')[1] ?? '{}') as S['EventoSseSaida']).statusNovo]).toEqual(['CANCELADO', true, 2, ': ok\n\n', true, 'CANCELADO']);
      recon.req.emit('close');
    } finally { vi.useRealTimers(); }
  });

  it('processa /__webhook por numeroPedido, apenas pagamentoId, 400 sem identificador e 404 inexistente', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a');
    const ped1 = criarPedido(estado, a, 'PIX', K1), ped2 = criarPedido(estado, a, 'PIX', K2);
    const pag2 = pagar<S['PagamentoSaida']>({ metodo: 'POST', caminho: `/pedidos/${ped2.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K4 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS });
    pagar({ metodo: 'POST', caminho: `/pedidos/${ped1.id}/pagamentos`, headers: { ...a, 'Idempotency-Key': K3 }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS });

    const porNumero = pagar<{ pedidoId: string; statusPagamento: string; statusPedido: string }>({ metodo: 'POST', caminho: '/__webhook', corpo: { numeroPedido: ped1.numero, tipo: 'PAGAMENTO_APROVADO' }, estado, agoraMs: BASE_MS });
    const porPagamento = pagar<{ pedidoId: string; pagamentoId: string; statusPagamento: string; statusPedido: string }>({ metodo: 'POST', caminho: '/__webhook', corpo: { pagamentoId: pag2?.corpo.id, tipo: 'PAGAMENTO_RECUSADO', motivo: 'Recusa teste' }, estado, agoraMs: BASE_MS });
    const semId = pagar<S['Problema']>({ metodo: 'POST', caminho: '/__webhook', corpo: { tipo: 'PAGAMENTO_APROVADO' }, estado, agoraMs: BASE_MS });
    const numInexistente = pagar<S['Problema']>({ metodo: 'POST', caminho: '/__webhook', corpo: { numeroPedido: 999999, tipo: 'PAGAMENTO_APROVADO' }, estado, agoraMs: BASE_MS });
    const pagInexistente = pagar<S['Problema']>({ metodo: 'POST', caminho: '/__webhook', corpo: { pagamentoId: K5, tipo: 'PAGAMENTO_APROVADO' }, estado, agoraMs: BASE_MS });

    expect([porNumero?.status, porNumero?.corpo.pedidoId, porNumero?.corpo.statusPagamento, porNumero?.corpo.statusPedido]).toEqual([200, ped1.id, 'APROVADO', 'PAGO']);
    expect([porPagamento?.status, porPagamento?.corpo.pedidoId, porPagamento?.corpo.pagamentoId, porPagamento?.corpo.statusPagamento, porPagamento?.corpo.statusPedido]).toEqual([200, ped2.id, pag2?.corpo.id, 'RECUSADO', 'AGUARDANDO_PAGAMENTO']);
    expect([semId?.status, numInexistente?.status, pagInexistente?.status]).toEqual([400, 404, 404]);
  });
});
