import { describe, expect, it } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { aplicarCenarioCarrinho, manipularCarrinho, obterEstadoEstoque } from '@/e2e/mocks/stub-carrinho.mjs';
import { aplicarCenarioPedidos, manipularPedidos } from '@/e2e/mocks/stub-pedidos.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const P = FIXTURE_IDS.produtos, E = FIXTURE_IDS.enderecos, U = FIXTURE_IDS.usuarios;
const K1 = '11111111-1111-4111-8111-111111111111', K2 = '22222222-2222-4222-8222-222222222222', K3 = '33333333-3333-4333-8333-333333333333', K4 = '44444444-4444-4444-8444-444444444444';
const pedir = <T>(args: Parameters<typeof manipularPedidos>[0]) => manipularPedidos(args) as { status: number; corpo: T; headers?: Record<string, string> } | null;
const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: Date.now() + 60_000 }), { authorization: `Bearer ${tok}` });
const add = (estado: Estado, headers: Record<string, string>, produtoId = P.hubUsbC, quantidade = 1) => manipularCarrinho({ metodo: 'POST', caminho: '/carrinho/itens', headers, corpo: { produtoId, quantidade }, estado });
const revisar = (estado: Estado, headers: Record<string, string>, enderecoEntregaId = E.clienteACasa) => pedir<S['RevisaoPedidoSaida']>({ metodo: 'POST', caminho: '/pedidos/revisao', headers, corpo: { enderecoEntregaId, formaPagamento: 'PIX' }, estado });
const criar = <T = S['PedidoDetalheSaida']>(estado: Estado, headers: Record<string, string>, corpo: Record<string, unknown>, key?: string) => pedir<T>({ metodo: 'POST', caminho: '/pedidos', headers: key ? { ...headers, 'Idempotency-Key': key } : headers, corpo, estado });

describe('stub-pedidos', () => {
  it('revisa deterministicamente, cria pedido, esvazia carrinho, bloqueia email pendente e isola GET/comprovante', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b'), p = auth(estado, U.clientePendente, 'p');
    add(estado, a, P.hubUsbC, 2);
    expect(revisar(estado, p)?.status).toBe(403);
    const rev1 = revisar(estado, a), rev2 = revisar(estado, a);
    expect([rev1?.status, rev1?.corpo.revisaoHash]).toEqual([200, rev2?.corpo.revisaoHash]);
    const criado = criar(estado, a, { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', revisaoHash: rev1?.corpo.revisaoHash }, K1);
    expect([criado?.status, criado?.headers?.['Idempotency-Key']]).toEqual([201, K1]);
    expect((manipularCarrinho({ metodo: 'GET', caminho: '/carrinho', headers: a, estado }) as { corpo: S['CarrinhoSaida'] }).corpo.itens).toHaveLength(0);
    const pid = criado?.corpo.id ?? '';
    expect(pedir<S['PedidoDetalheSaida']>({ metodo: 'GET', caminho: `/pedidos/${pid}`, headers: a, estado })?.corpo.numero).toBe(criado?.corpo.numero);
    expect(pedir<S['ComprovantePedidoSaida']>({ metodo: 'GET', caminho: `/pedidos/${pid}/comprovante`, headers: a, estado })?.corpo.loja.cnpj).toBeTruthy();
    expect(pedir<S['Problema']>({ metodo: 'GET', caminho: `/pedidos/${pid}`, headers: b, estado })?.status).toBe(404);
    expect(pedir<S['Problema']>({ metodo: 'GET', caminho: `/pedidos/${pid}/comprovante`, headers: b, estado })?.status).toBe(404);
  });

  it('cobre as quatro situacoes da ADR-0007 (ausente 400, repeticao 201, corpo diferente 422, em andamento 409)', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'); add(estado, a);
    const corpo = { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', revisaoHash: revisar(estado, a)?.corpo.revisaoHash ?? '' };
    expect(criar<S['Problema']>(estado, a, corpo)?.corpo.codigo).toBe('IDEMPOTENCY_KEY_AUSENTE');
    aplicarCenarioPedidos({ tipo: 'IDEMPOTENCIA_EM_ANDAMENTO', chave: K1 }, estado);
    expect(criar<S['Problema']>(estado, a, corpo, K1)?.corpo.codigo).toBe('IDEMPOTENCIA_EM_ANDAMENTO');
    const r1 = criar(estado, a, corpo, K1), r2 = criar(estado, a, corpo, K1);
    expect([r1?.status, r2?.status, r2?.corpo.id]).toEqual([201, 201, r1?.corpo.id]);
    const dif = criar<S['Problema']>(estado, a, { ...corpo, formaPagamento: 'BOLETO' }, K1);
    expect([dif?.status, dif?.corpo.codigo]).toEqual([422, 'IDEMPOTENCIA_CORPO_DIFERENTE']);
  });

  it('retorna 409 VALORES_ALTERADOS quando o preco muda apos revisao e suporta cenarios forcados', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'); add(estado, a);
    const hash = revisar(estado, a)?.corpo.revisaoHash ?? '';
    aplicarCenarioCarrinho({ tipo: 'PRECO_ALTERADO', produtoId: P.hubUsbC, precoCentavos: 25000 }, estado);
    const alt = criar<S['ProblemaValoresAlterados']>(estado, a, { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', revisaoHash: hash }, K1);
    expect([alt?.status, alt?.corpo.codigo, alt?.corpo.novosValores.subtotalCentavos, alt?.corpo.novosValores.alteracoes[0]?.precoAtualCentavos]).toEqual([409, 'VALORES_ALTERADOS', 25000, 25000]);
    aplicarCenarioPedidos({ tipo: 'LIMITE_PEDIDOS_PENDENTES' }, estado);
    expect(criar<S['ProblemaLimitePedidosPendentes']>(estado, a, { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', revisaoHash: hash }, K2)?.corpo.codigo).toBe('LIMITE_PEDIDOS_PENDENTES');
  });

  it('reserva ultima unidade no estoque compartilhado e aplica limite de 3 pedidos aguardando pagamento', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b'), est = obterEstadoEstoque(estado);
    est.definir(P.hubUsbC, 1); add(estado, a); add(estado, b);
    const hA = revisar(estado, a, E.clienteACasa)?.corpo.revisaoHash ?? '', hB = revisar(estado, b, E.clienteBResidencia)?.corpo.revisaoHash ?? '';
    expect(criar(estado, a, { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', revisaoHash: hA }, K1)?.status).toBe(201);
    expect(est.obter(P.hubUsbC)).toBe(0);
    const sem = criar<S['ProblemaEstoqueInsuficiente']>(estado, b, { enderecoEntregaId: E.clienteBResidencia, formaPagamento: 'PIX', revisaoHash: hB }, K2);
    expect([sem?.status, sem?.corpo.codigo, sem?.corpo.itensSemEstoque[0]?.estoqueDisponivel]).toEqual([409, 'ESTOQUE_INSUFICIENTE', 0]);
    for (const key of [K2, K3]) { add(estado, a, P.mouseOptico); expect(criar(estado, a, { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', revisaoHash: revisar(estado, a)?.corpo.revisaoHash ?? '' }, key)?.status).toBe(201); }
    add(estado, a, P.mouseOptico);
    const lim = criar<S['ProblemaLimitePedidosPendentes']>(estado, a, { enderecoEntregaId: E.clienteACasa, formaPagamento: 'PIX', revisaoHash: revisar(estado, a)?.corpo.revisaoHash ?? '' }, K4);
    expect([lim?.status, lim?.corpo.codigo, lim?.corpo.limite, lim?.corpo.pedidosPendentes.length]).toEqual([409, 'LIMITE_PEDIDOS_PENDENTES', 3, 3]);
  });
});
