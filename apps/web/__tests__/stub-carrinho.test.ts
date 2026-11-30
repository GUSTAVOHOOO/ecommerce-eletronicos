import { describe, expect, it } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { aplicarCenarioCarrinho, manipularCarrinho, obterEstadoEstoque } from '@/e2e/mocks/stub-carrinho.mjs';

type Carrinho = components['schemas']['CarrinhoSaida'];
type Uniao = components['schemas']['UniaoCarrinhoSaida'];
type Problema = components['schemas']['Problema'];
const P = FIXTURE_IDS.produtos;
const chamar = <T>(args: Parameters<typeof manipularCarrinho>[0]) => manipularCarrinho(args) as { status: number; corpo: T } | null;

function authClienteA(estado: ReturnType<typeof criarEstadoInicialMarco1>) {
  estado.sessoes.set('s1', { id: 's1', usuarioId: FIXTURE_IDS.usuarios.clienteA, revogada: false });
  estado.accessTokens.set('tok-a', { sessaoId: 's1', usuarioId: FIXTURE_IDS.usuarios.clienteA, expiraEmMs: Date.now() + 60_000 });
  return { authorization: 'Bearer tok-a' };
}

describe('stub-carrinho', () => {
  it('limita soma ao estoque sem reservar e recusa produto desativado', () => {
    const estado = criarEstadoInicialMarco1(), estoque = obterEstadoEstoque(estado);
    expect(estoque.definir(P.hubUsbC, 4)).toBe(true);
    const r1 = chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', corpo: { produtoId: P.hubUsbC, quantidade: 3 }, estado });
    const tok = r1?.corpo.tokenVisitante ?? '';
    expect(r1?.status).toBe(200);
    expect(estoque.obter(P.hubUsbC)).toBe(4);
    const r2 = chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', headers: { 'x-carrinho-id': tok }, corpo: { produtoId: P.hubUsbC, quantidade: 3 }, estado });
    expect(r2?.corpo.itens[0]?.quantidade).toBe(4);
    expect(r2?.corpo.avisos[0]?.tipo).toBe('QUANTIDADE_REDUZIDA');
    const rDes = chamar<Problema>({ metodo: 'POST', caminho: '/carrinho/itens', headers: { 'x-carrinho-id': tok }, corpo: { produtoId: P.notebookLegado, quantidade: 1 }, estado });
    expect(rDes?.status).toBe(409);
    expect(rDes?.corpo.codigo).toBe('PRODUTO_INDISPONIVEL');
  });

  it('une carrinhos com reducao por estoque, retirada de desativado e aviso de preco', () => {
    const estado = criarEstadoInicialMarco1(), auth = authClienteA(estado);
    obterEstadoEstoque(estado).definir(P.hubUsbC, 4);
    chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', headers: auth, corpo: { produtoId: P.hubUsbC, quantidade: 3 }, estado });
    chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', headers: auth, corpo: { produtoId: P.mouseOptico, quantidade: 1 }, estado });
    const tok = chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', corpo: { produtoId: P.hubUsbC, quantidade: 2 }, estado })?.corpo.tokenVisitante ?? '';
    chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', headers: { 'x-carrinho-id': tok }, corpo: { produtoId: P.tecladoMecanico, quantidade: 1 }, estado });
    aplicarCenarioCarrinho({ tipo: 'PRODUTO_DESATIVADO', produtoId: P.mouseOptico }, estado);
    aplicarCenarioCarrinho({ tipo: 'PRECO_ALTERADO', produtoId: P.tecladoMecanico, precoCentavos: 39000 }, estado);
    const u = chamar<Uniao>({ metodo: 'POST', caminho: '/carrinho/uniao', headers: { ...auth, 'x-carrinho-id': tok }, estado });
    expect(u?.status).toBe(200);
    expect(u?.corpo.carrinho.itens).toHaveLength(2);
    expect(u?.corpo.carrinho.itens.find((i) => i.produtoId === P.hubUsbC)?.quantidade).toBe(4);
    expect(u?.corpo.avisos.map((a) => a.tipo)).toEqual(expect.arrayContaining(['QUANTIDADE_REDUZIDA', 'PRODUTO_DESATIVADO', 'PRECO_ALTERADO']));
  });

  it('emite avisos D-25 via cenario, exclui desativado do subtotal e suporta PATCH/DELETE/cupom/frete', () => {
    const estado = criarEstadoInicialMarco1();
    const tok = chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', corpo: { produtoId: P.hubUsbC, quantidade: 2 }, estado })?.corpo.tokenVisitante ?? '';
    chamar<Carrinho>({ metodo: 'POST', caminho: '/carrinho/itens', headers: { 'x-carrinho-id': tok }, corpo: { produtoId: P.mouseOptico, quantidade: 1 }, estado });
    aplicarCenarioCarrinho({ tipo: 'PRODUTO_DESATIVADO', produtoId: P.mouseOptico }, estado);
    aplicarCenarioCarrinho({ tipo: 'ESTOQUE_REDUZIDO', produtoId: P.hubUsbC, estoqueDisponivel: 1 }, estado);
    const g = chamar<Carrinho>({ metodo: 'GET', caminho: '/carrinho', query: new URLSearchParams({ cupomCodigo: 'FIXO50', cep: '01310100' }), headers: { 'x-carrinho-id': tok }, estado });
    expect([g?.corpo.subtotalCentavos, g?.corpo.descontoCupomCentavos, g?.corpo.freteSimulado?.freteGratis]).toEqual([40000, 5000, true]);
    expect(g?.corpo.avisos.map((a) => a.tipo)).toEqual(expect.arrayContaining(['PRODUTO_DESATIVADO', 'ESTOQUE_INSUFICIENTE']));
    expect(chamar<Carrinho>({ metodo: 'PATCH', caminho: `/carrinho/itens/${P.hubUsbC}`, headers: { 'x-carrinho-id': tok }, corpo: { quantidade: 1 }, estado })?.status).toBe(200);
    expect(chamar<Carrinho>({ metodo: 'DELETE', caminho: `/carrinho/itens/${P.mouseOptico}`, headers: { 'x-carrinho-id': tok }, estado })?.corpo.itens).toHaveLength(1);
  });
});
