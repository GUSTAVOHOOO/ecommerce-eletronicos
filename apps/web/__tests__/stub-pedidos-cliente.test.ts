import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularCarrinho, obterEstadoEstoque } from '@/e2e/mocks/stub-carrinho.mjs';
import { manipularPedidos } from '@/e2e/mocks/stub-pedidos.mjs';
import { manipularPagamentos } from '@/e2e/mocks/stub-pagamentos.mjs';
import { manipularNotificacoes } from '@/e2e/mocks/stub-m3-notificacoes.mjs';
import { aplicarCenario, manipularPedidosCliente, tratarRota } from '@/e2e/mocks/stub-m3-pedidos-cliente.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const P = FIXTURE_IDS.produtos, E = FIXTURE_IDS.enderecos, U = FIXTURE_IDS.usuarios, BASE_MS = Date.now();
const chamar = <T>(args: Parameters<typeof manipularPedidosCliente>[0]) => manipularPedidosCliente(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: BASE_MS + 3600_000 }), { authorization: `Bearer ${tok}` });

function criarPedido(estado: Estado, headers: Record<string, string>, opts: { enderecoId?: string; produtoId?: string; qtd?: number; cupom?: string; key: string; agoraMs?: number }) {
  const ms = opts.agoraMs ?? BASE_MS, end = opts.enderecoId ?? E.clienteACasa;
  manipularCarrinho({ metodo: 'POST', caminho: '/carrinho/itens', headers, corpo: { produtoId: opts.produtoId ?? P.hubUsbC, quantidade: opts.qtd ?? 1 }, estado, agoraMs: ms });
  const corpoRev: Record<string, unknown> = { enderecoEntregaId: end, formaPagamento: 'PIX', ...(opts.cupom ? { cupomCodigo: opts.cupom } : {}) };
  const rev = manipularPedidos({ metodo: 'POST', caminho: '/pedidos/revisao', headers, corpo: corpoRev, estado, agoraMs: ms }) as { corpo: S['RevisaoPedidoSaida'] };
  return (manipularPedidos({ metodo: 'POST', caminho: '/pedidos', headers: { ...headers, 'Idempotency-Key': opts.key }, corpo: { ...corpoRev, revisaoHash: rev.corpo.revisaoHash }, estado, agoraMs: ms }) as { corpo: S['PedidoDetalheSaida'] }).corpo;
}

function pagarPix(estado: Estado, headers: Record<string, string>, pedidoId: string, key: string, aprovar: boolean) {
  manipularPagamentos({ metodo: 'POST', caminho: `/pedidos/${pedidoId}/pagamentos`, headers: { ...headers, 'Idempotency-Key': key }, corpo: { forma: 'PIX' }, estado, agoraMs: BASE_MS });
  if (aprovar) manipularPagamentos({ metodo: 'POST', caminho: '/__webhook', corpo: { pedidoId, tipo: 'PAGAMENTO_APROVADO' }, estado, agoraMs: BASE_MS + 100 });
}

describe('stub-m3-pedidos-cliente', () => {
  it('lista pedidos isolados por cliente, filtrados por status, ordenados do mais novo e paginados', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b');
    const p1 = criarPedido(estado, a, { key: '11111111-1111-4111-8111-111111111111', qtd: 2, agoraMs: BASE_MS });
    const p2 = criarPedido(estado, a, { key: '22222222-2222-4222-8222-222222222222', agoraMs: BASE_MS + 5000 });
    const p3 = criarPedido(estado, a, { key: '33333333-3333-4333-8333-333333333333', agoraMs: BASE_MS + 10_000 });
    criarPedido(estado, b, { enderecoId: E.clienteBResidencia, key: '44444444-4444-4444-8444-444444444444', agoraMs: BASE_MS + 15_000 });
    aplicarCenario({ tipo: 'PEDIDO_STATUS', pedidoId: p2.id, status: 'PAGO' }, estado, BASE_MS + 16_000);

    const pag1 = chamar<S['PedidosPaginadosSaida']>({ metodo: 'GET', caminho: '/v1/pedidos', query: new URLSearchParams('page=1&size=2'), headers: a, estado, agoraMs: BASE_MS + 20_000 });
    const pag2 = chamar<S['PedidosPaginadosSaida']>({ metodo: 'GET', caminho: '/pedidos?page=2&size=2', headers: a, estado, agoraMs: BASE_MS + 20_000 });
    const pagos = chamar<S['PedidosPaginadosSaida']>({ metodo: 'GET', caminho: '/pedidos', query: { status: 'PAGO' }, headers: a, estado, agoraMs: BASE_MS + 20_000 });
    expect([pag1?.status, pag1?.corpo.total, pag1?.corpo.itens.map((i) => i.id), pag2?.corpo.itens.map((i) => i.id)]).toEqual([200, 3, [p3.id, p2.id], [p1.id]]);
    expect([pag2?.corpo.itens[0]?.totalItens, pagos?.corpo.total, pagos?.corpo.itens[0]?.id]).toEqual([2, 1, p2.id]);
    expect(chamar<S['PedidosPaginadosSaida']>({ metodo: 'GET', caminho: '/pedidos', headers: b, estado, agoraMs: BASE_MS + 20_000 })?.corpo.total).toBe(1);
    expect([chamar<S['Problema']>({ metodo: 'GET', caminho: '/pedidos?status=INVALIDO', headers: a, estado, agoraMs: BASE_MS })?.status, chamar<S['Problema']>({ metodo: 'GET', caminho: '/pedidos?size=51', headers: a, estado, agoraMs: BASE_MS })?.status]).toEqual([400, 400]);
  });

  it('cancela AGUARDANDO_PAGAMENTO com devolucao de estoque, cupom, pagamento PENDENTE->CANCELADO, sem estorno e com idempotencia', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), est = obterEstadoEstoque(estado);
    const estoqueAntes = est.obter(P.hubUsbC);
    const ped = criarPedido(estado, a, { qtd: 2, cupom: 'FIXO50', key: '11111111-1111-4111-8111-111111111112' });
    pagarPix(estado, a, ped.id, '11111111-1111-4111-8111-111111111113', false);
    expect(est.obter(P.hubUsbC)).toBe(estoqueAntes - 2);

    const c1 = chamar<S['PedidoDetalheSaida']>({ metodo: 'POST', caminho: `/v1/pedidos/${ped.id}/cancelamento`, headers: a, estado, agoraMs: BASE_MS + 1000 });
    const c2 = chamar<S['PedidoDetalheSaida']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/cancelamento`, headers: a, estado, agoraMs: BASE_MS + 9000 });
    const notifs = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: a, estado, agoraMs: BASE_MS + 10_000 }) as { corpo: S['NotificacoesPaginadasSaida'] };
    expect([c1?.status, c1?.corpo.status, c1?.corpo.pagamentos[0]?.status, c1?.corpo.estornos.length, c1?.corpo.historico.at(-1)?.autorPapel]).toEqual([200, 'CANCELADO', 'CANCELADO', 0, 'CLIENTE']);
    expect([est.obter(P.hubUsbC), c2?.status, c2?.corpo.canceladoEm, c2?.corpo.historico.length, notifs.corpo.total]).toEqual([estoqueAntes, 200, c1?.corpo.canceladoEm, c1?.corpo.historico.length, 1]);
    manipularCarrinho({ metodo: 'POST', caminho: '/carrinho/itens', headers: a, corpo: { produtoId: P.hubUsbC, quantidade: 1 }, estado, agoraMs: BASE_MS + 10_000 });
    expect(manipularPedidos({ metodo: 'POST', caminho: '/pedidos/revisao', headers: a, corpo: { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', cupomCodigo: 'FIXO50' }, estado, agoraMs: BASE_MS + 10_000 })?.status).toBe(200);
  });

  it('cancela PAGO e EM_SEPARACAO criando estorno SOLICITADO so com pagamento aprovado e conclui estorno sem duplicar notificacao', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a');
    const pPago = criarPedido(estado, a, { key: '22222222-2222-4222-8222-222222222221' });
    pagarPix(estado, a, pPago.id, '22222222-2222-4222-8222-222222222223', true);
    const pSep = criarPedido(estado, a, { key: '22222222-2222-4222-8222-222222222224' });
    pagarPix(estado, a, pSep.id, '22222222-2222-4222-8222-222222222225', true);
    aplicarCenario({ tipo: 'PEDIDO_STATUS', pedidoId: pSep.id, status: 'EM_SEPARACAO' }, estado, BASE_MS + 500);
    const pSemPag = criarPedido(estado, a, { key: '22222222-2222-4222-8222-222222222226' });
    aplicarCenario({ tipo: 'PEDIDO_STATUS', pedidoId: pSemPag.id, status: 'PAGO' }, estado, BASE_MS + 600);

    const cPago = chamar<S['PedidoDetalheSaida']>({ metodo: 'POST', caminho: `/pedidos/${pPago.id}/cancelamento`, headers: a, estado, agoraMs: BASE_MS + 1000 });
    const cSep = chamar<S['PedidoDetalheSaida']>({ metodo: 'POST', caminho: `/pedidos/${pSep.id}/cancelamento`, headers: a, estado, agoraMs: BASE_MS + 1500 });
    const cSemPag = chamar<S['PedidoDetalheSaida']>({ metodo: 'POST', caminho: `/pedidos/${pSemPag.id}/cancelamento`, headers: a, estado, agoraMs: BASE_MS + 1800 });
    expect([cPago?.corpo.estornos[0]?.status, cPago?.corpo.estornos[0]?.valorCentavos, cSep?.corpo.estornos[0]?.status, cSemPag?.corpo.estornos.length]).toEqual(['SOLICITADO', pPago.totalCentavos, 'SOLICITADO', 0]);

    const e1 = aplicarCenario({ tipo: 'ESTORNO_CONCLUIDO', pedidoId: pPago.id }, estado, BASE_MS + 2000);
    const e2 = aplicarCenario({ tipo: 'ESTORNO_CONCLUIDO', pedidoId: pPago.id }, estado, BASE_MS + 3000);
    const notifs = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: a, estado, agoraMs: BASE_MS + 4000 }) as { corpo: S['NotificacoesPaginadasSaida'] };
    const estNotifs = notifs.corpo.itens.filter((n) => n.tipo === 'ESTORNO_CONCLUIDO');
    expect([e1?.duplicado, e2?.duplicado, cPago?.corpo.estornos[0]?.status, cPago?.corpo.estornos[0]?.concluidoEm, cPago?.corpo.pagamentos[0]?.status, estNotifs.length]).toEqual([false, true, 'CONCLUIDO', new Date(BASE_MS + 2000).toISOString(), 'ESTORNADO', 1]);
  });

  it('recusa 409 em ENVIADO/ENTREGUE, 403 para outros papeis, 404 para outro cliente, aplica PEDIDO_STATUS e integra tratarRota', async () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b'), op = auth(estado, U.operador, 'op');
    estado.usuarios.find((u) => u.id === U.admin)!.trocaSenhaObrigatoria = false;
    const adm = auth(estado, U.admin, 'adm');
    const ped = criarPedido(estado, a, { key: '33333333-3333-4333-8333-333333333331' });
    aplicarCenario({ tipo: 'PEDIDO_STATUS', pedidoId: ped.id, status: 'ENVIADO', diasAtras: 2 }, estado, BASE_MS);
    expect([ped.transportadora, Boolean(ped.codigoRastreio), Boolean(ped.enviadoEm), Boolean(ped.pagoEm)]).toEqual(['CORREIOS', true, true, true]);
    expect(chamar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/cancelamento`, headers: a, estado, agoraMs: BASE_MS })?.status).toBe(409);

    aplicarCenario({ tipo: 'PEDIDO_STATUS', pedidoId: ped.id, status: 'ENTREGUE', diasAtras: 10 }, estado, BASE_MS);
    expect([ped.status, ped.entregueEm, Date.parse(ped.pagoEm!) <= Date.parse(ped.enviadoEm!), Date.parse(ped.enviadoEm!) <= Date.parse(ped.entregueEm!)]).toEqual(['ENTREGUE', new Date(BASE_MS - 10 * 86_400_000).toISOString(), true, true]);
    expect([
      chamar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/cancelamento`, headers: a, estado, agoraMs: BASE_MS })?.status,
      chamar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/cancelamento`, headers: b, estado, agoraMs: BASE_MS })?.status,
      chamar<S['Problema']>({ metodo: 'POST', caminho: `/pedidos/${ped.id}/cancelamento`, headers: op, estado, agoraMs: BASE_MS })?.status,
      chamar<S['Problema']>({ metodo: 'GET', caminho: '/pedidos', headers: adm, estado, agoraMs: BASE_MS })?.status,
      chamar<S['Problema']>({ metodo: 'GET', caminho: '/pedidos', estado, agoraMs: BASE_MS })?.status,
      aplicarCenario({ tipo: 'OUTRO_TIPO', pedidoId: ped.id }, estado, BASE_MS),
    ]).toEqual([409, 404, 403, 403, 401, null]);

    const enviarJson = vi.fn(), enviarProblema = vi.fn();
    const base = { req: { headers: a }, res: {}, estado, url: new URL('http://127.0.0.1/pedidos'), instance: '/pedidos', correlationId: 'cid-1', enviarJson, enviarProblema };
    expect([await tratarRota({ ...base, metodo: 'POST', caminho: '/pedidos' }), await tratarRota({ ...base, metodo: 'GET', caminho: `/pedidos/${ped.id}` }), await tratarRota({ ...base, metodo: 'GET', caminho: '/pedidos' })]).toEqual([false, false, true]);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 200, expect.objectContaining({ total: 1 }), 'cid-1');
  });
});
