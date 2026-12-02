/**
 * Aceite do Marco 4 (X6): painel do Administrador (TC-ADM-13), com PostgreSQL real.
 *
 * O banco é compartilhado com todas as suítes (decisão 10 do plano-m4): o teste lê o painel, monta o
 * cenário 2 do caso e lê de novo, afirmando só as DIFERENÇAS. O cenário 1 (nenhum Pedido pago no mês,
 * receita e ticket R$ 0,00 sem divisão por zero) fica no unitário da PN1 (painel-admin.service.spec.ts):
 * zerar o banco quebraria as outras suítes.
 *
 * Simulado por SQL (o relógio da API não é controlável): os Pedidos de R$ 300,00 e R$ 500,00 nascem pelo
 * helper central `inserirPedidoSql` (com item, frete zero) e são pagos pela rota real; o Pedido do Estorno
 * de R$ 200,00 e o atrasado têm `pago_em` recuado para antes do mês. O Estorno conclui pelo webhook real.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { inicioDoAtraso, periodosDoPainel } from '../src/common/tempo/dias-uteis.js';
import { AmbienteAdminOperacao } from './apoio-admin-operacao.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

interface Painel {
  receitaDiaCentavos: number;
  receitaMesCentavos: number;
  ticketMedioMesCentavos: number;
  pedidosPorStatus: Array<{ status: string; quantidade: number }>;
  produtosAbaixoEstoqueMinimo: Array<{ id: string; nome: string; estoque: number; estoqueMinimo: number }>;
  totalPedidosAtrasados: number;
  totalOcorrenciasAbertas: number;
}

executar('Painel do Administrador (PostgreSQL)', () => {
  const amb = new AmbienteAdminOperacao();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 120_000);

  async function painel(): Promise<Painel> {
    return (await amb.ler(amb.adm1.auth, '/v1/admin/painel').expect(200)).body as Painel;
  }

  const porStatus = (p: Painel) => Object.fromEntries(p.pedidosPorStatus.map((c) => [c.status, c.quantidade]));

  /** Pedido por SQL (helper central, com item e frete zero) pago na rota real com o cartão 4242…. */
  async function pedidoPago(clienteId: string, auth: string, totalCentavos: number): Promise<string> {
    const pedido = await amb.criarPedido(clienteId, 'CARTAO_CREDITO', { totalCentavos });
    await amb.pagarComCartao(auth, pedido.id);
    return pedido.id;
  }

  it(
    'TC-ADM-13 cenário 2 por delta: +R$ 600,00 de receita (300 + 500 - 200), Status, ticket, Estoque Mínimo, 1 atrasado e 1 Ocorrência aberta',
    async () => {
      const cliente = await amb.criarCliente('adm13');
      const antes = await painel();

      const agora = new Date();
      const { inicioMes, fimMes } = periodosDoPainel(agora);
      const antesDoMes = new Date(inicioMes.getTime() - 24 * 3_600_000);

      // 2 Pedidos pagos no mês (R$ 300,00 e R$ 500,00); a Ocorrência aberta fica no de R$ 300,00.
      const de300 = await pedidoPago(cliente.id, cliente.auth, 30_000);
      const de500 = await pedidoPago(cliente.id, cliente.auth, 50_000);
      await amb.abrirOcorrencia(de300);

      // Estorno de R$ 200,00 concluído hoje, de um Pedido pago antes do mês (pago_em recuado por SQL).
      const de200 = await pedidoPago(cliente.id, cliente.auth, 20_000);
      await amb.recuarPagamento(de200, antesDoMes);
      await amb.cancelarComoAdmin(amb.adm1.auth, de200, 'Estorno do cenario do painel').expect(200);
      await amb.finalizarEstorno(de200, 'ESTORNO_CONCLUIDO');

      // 1 atrasado (Pago há mais de 2 dias úteis) com pago_em fora do mês, para não somar na receita.
      const limite = Math.min(inicioMes.getTime(), inicioDoAtraso(agora, 3).getTime());
      const atrasado = await pedidoPago(cliente.id, cliente.auth, 10_000);
      await amb.recuarPagamento(atrasado, new Date(limite - 3_600_000));

      // 1 Produto ativo no Estoque Mínimo.
      const produto = await amb.criarProduto('adm13-minimo', { estoque: 2 });
      await amb.banco.query('UPDATE produtos SET estoque_minimo = 5 WHERE id = $1', [produto]);

      const depois = await painel();

      expect(depois.receitaMesCentavos - antes.receitaMesCentavos).toBe(60_000);
      expect(depois.receitaDiaCentavos - antes.receitaDiaCentavos).toBe(60_000);
      const delta = Object.fromEntries(
        Object.entries(porStatus(depois)).map(([status, n]) => [status, n - (porStatus(antes)[status] ?? 0)]),
      );
      expect(delta).toEqual({
        AGUARDANDO_PAGAMENTO: 0,
        PAGO: 3,
        EM_SEPARACAO: 0,
        ENVIADO: 0,
        ENTREGUE: 0,
        CANCELADO: 1,
      });
      expect(depois.totalPedidosAtrasados - antes.totalPedidosAtrasados).toBe(1);
      expect(depois.totalOcorrenciasAbertas - antes.totalOcorrenciasAbertas).toBe(1);
      expect(antes.produtosAbaixoEstoqueMinimo.some((p) => p.id === produto)).toBe(false);
      expect(depois.produtosAbaixoEstoqueMinimo).toEqual(
        expect.arrayContaining([{ id: produto, nome: 'Produto adm13-minimo', estoque: 2, estoqueMinimo: 5 }]),
      );

      // Ticket médio = receita líquida do mês ÷ Pedidos pagos no mês (decisão P2), arredondado ao centavo.
      const pagosNoMes = await amb.contar('SELECT count(*) AS n FROM pedidos WHERE pago_em >= $1 AND pago_em < $2', [
        inicioMes,
        fimMes,
      ]);
      expect(pagosNoMes).toBeGreaterThanOrEqual(2);
      const receita = depois.receitaMesCentavos;
      if (receita <= 0) expect(depois.ticketMedioMesCentavos).toBe(0);
      else expect(Math.abs(depois.ticketMedioMesCentavos * pagosNoMes - receita)).toBeLessThanOrEqual(pagosNoMes / 2);
      for (const p of [antes, depois]) expect(p.ticketMedioMesCentavos).toBeGreaterThanOrEqual(0);

      // Os Pedidos do cenário, conferidos no próprio banco.
      expect(await Promise.all([de300, de500, de200, atrasado].map((id) => amb.statusPedido(id)))).toEqual([
        'PAGO',
        'PAGO',
        'CANCELADO',
        'PAGO',
      ]);
      expect((await amb.estornosDoPedido(de200)).map((e) => [e.status, e.valor_centavos])).toEqual([['CONCLUIDO', 20_000]]);
    },
    180_000,
  );
});
