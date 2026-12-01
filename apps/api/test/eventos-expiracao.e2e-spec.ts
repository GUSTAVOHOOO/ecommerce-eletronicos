import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { ExpiracaoPrazoJob } from '../src/modules/pagamentos/expiracao-prazo.job.js';
import { AmbientePagamentos } from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

/** Preço e peso fixos dos Produtos do teste: totais exatos para ck_pedidos_total e ck_itens_pedido_total. */
const PRECO = 10_000;
const PESO = 500;
const ESTOQUE_INICIAL = 1_000;
const DESCONTO = 1_000;
const MOTIVO = 'Prazo de Pagamento expirado.';

interface ItemSemente {
  produtoId: string;
  quantidade: number;
}

interface PedidoSemente {
  id: string;
  totalCentavos: number;
  itens: ItemSemente[];
  pagamentoId: string | null;
  referencia: string | null;
  comCupom: boolean;
}

executar('Expiração do Prazo de Pagamento com duas instâncias (PostgreSQL)', () => {
  const amb = new AmbientePagamentos();

  beforeAll(async () => {
    await amb.iniciar();
  }, 30_000);

  afterAll(async () => {
    await amb.encerrar();
  }, 30_000);

  /** Subcategoria e Produtos ativos com Estoque inicial lançado como ENTRADA (invariante estoque = soma das Movimentações). */
  async function criarProdutos(rotulo: string, adminId: string, quantidade: number): Promise<string[]> {
    const sufixo = randomUUID();
    const pai = await amb.id('INSERT INTO categorias (nivel, nome, slug) VALUES (1, $1, $2) RETURNING id', [
      `Teste ${rotulo} ${sufixo}`,
      `${rotulo}-${sufixo}`,
    ]);
    const sub = await amb.id(
      "INSERT INTO categorias (categoria_pai_id, nivel, nivel_pai, nome, slug) VALUES ($1, 2, 1, 'Sub', $2) RETURNING id",
      [pai, `${rotulo}-sub-${sufixo}`],
    );
    const produtos: string[] = [];
    for (let i = 0; i < quantidade; i++) {
      const produtoId = await amb.id(
        `INSERT INTO produtos (categoria_id, nome, slug, marca, descricao, preco_centavos, peso_gramas, estoque, estoque_minimo, ativo)
         VALUES ($1, $2, $3, 'Marca', 'Descricao', $4, $5, $6, 0, true) RETURNING id`,
        [sub, `Produto ${rotulo} ${i}`, `${rotulo}-p${i}-${sufixo}`, PRECO, PESO, ESTOQUE_INICIAL],
      );
      await amb.banco.query(
        "INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, autor_id) VALUES ($1, 'ENTRADA', $2, $2, 'Estoque inicial do teste', $3)",
        [produtoId, ESTOQUE_INICIAL, adminId],
      );
      produtos.push(produtoId);
    }
    return produtos;
  }

  /**
   * Pedido já vencido criado como a criação faz (criacao-pedido.service.ts): Histórico do Cliente,
   * itens com RESERVA de Estoque, uso de Cupom contado em `cupons.usos` e, se pedido, Pagamento PENDENTE.
   * PIX: criado há 2 h com prazo de 30 min; boleto: criado há 4 dias com prazo de 3 dias.
   */
  async function criarPedidoVencido(
    clienteId: string,
    forma: 'PIX' | 'BOLETO',
    itens: ItemSemente[],
    opcoes: { cupom?: { id: string; codigo: string }; comPagamento: boolean },
  ): Promise<PedidoSemente> {
    const subtotal = itens.reduce((soma, item) => soma + item.quantidade * PRECO, 0);
    const desconto = opcoes.cupom ? DESCONTO : 0;
    const total = subtotal - desconto;
    const peso = itens.reduce((soma, item) => soma + item.quantidade * PESO, 0);
    const id = await amb.id(
      `INSERT INTO pedidos (
        cliente_id, forma_pagamento, parcelas, subtotal_centavos, desconto_cupom_centavos, cupom_codigo, frete_centavos,
        total_centavos, peso_total_gramas, regiao_frete_digito, prazo_entrega_dias_uteis,
        entrega_destinatario, entrega_cep, entrega_logradouro, entrega_numero, entrega_bairro,
        entrega_cidade, entrega_uf, criado_em, prazo_pagamento_em
      ) VALUES (
        $1, $2::forma_pagamento, 1, $3, $4, $5::citext, 0, $6, $7, '6', 2,
        'Cliente Expiração', '60000000', 'Rua Teste', '123', 'Centro', 'Fortaleza', 'CE',
        now() - CASE WHEN $2::forma_pagamento = 'BOLETO' THEN interval '4 days' ELSE interval '2 hours' END,
        now() - CASE WHEN $2::forma_pagamento = 'BOLETO' THEN interval '1 day' ELSE interval '90 minutes' END
      ) RETURNING id`,
      [clienteId, forma, subtotal, desconto, opcoes.cupom?.codigo ?? null, total, peso],
    );
    await amb.banco.query(
      "INSERT INTO historico_pedido (pedido_id, status_novo, autor_id, autor_papel) VALUES ($1, 'AGUARDANDO_PAGAMENTO', $2, 'CLIENTE')",
      [id, clienteId],
    );
    const ordenados = [...itens].sort((a, b) => (a.produtoId < b.produtoId ? -1 : 1));
    for (const [indice, item] of ordenados.entries()) {
      const descontoItem = indice === 0 ? desconto : 0;
      await amb.banco.query(
        `INSERT INTO itens_pedido (pedido_id, produto_id, produto_nome, produto_marca, quantidade, preco_unitario_original_centavos,
          preco_unitario_centavos, desconto_cupom_centavos, total_centavos, peso_unitario_gramas)
         VALUES ($1, $2, 'Produto Expiração', 'Marca', $3, $4, $4, $5, $6, $7)`,
        [id, item.produtoId, item.quantidade, PRECO, descontoItem, item.quantidade * PRECO - descontoItem, PESO],
      );
      const [reservado] = (await amb.banco.query(
        'WITH atualizados AS (UPDATE produtos SET estoque = estoque - $2 WHERE id = $1 AND estoque >= $2 RETURNING estoque) SELECT estoque FROM atualizados',
        [item.produtoId, item.quantidade],
      )) as Array<{ estoque: number }>;
      await amb.banco.query(
        "INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, pedido_id) VALUES ($1, 'RESERVA', $2, $3, 'Reserva na criação do Pedido', $4)",
        [item.produtoId, -item.quantidade, reservado!.estoque, id],
      );
    }
    if (opcoes.cupom) {
      await amb.banco.query(
        'INSERT INTO usos_cupom (cupom_id, cliente_id, pedido_id, exclusivo_por_cliente, desconto_centavos) VALUES ($1, $2, $3, false, $4)',
        [opcoes.cupom.id, clienteId, id, desconto],
      );
      await amb.banco.query('UPDATE cupons SET usos = usos + 1 WHERE id = $1', [opcoes.cupom.id]);
    }
    let pagamentoId: string | null = null;
    let referencia: string | null = null;
    if (opcoes.comPagamento) {
      referencia = `sim-e2e-${randomUUID()}`;
      pagamentoId = await amb.id(
        `INSERT INTO pagamentos (pedido_id, forma, valor_centavos, referencia_externa, expira_em)
         SELECT id, forma_pagamento, total_centavos, $2, prazo_pagamento_em FROM pedidos WHERE id = $1 RETURNING id`,
        [id, referencia],
      );
    }
    return { id, totalCentavos: total, itens, pagamentoId, referencia, comCupom: Boolean(opcoes.cupom) };
  }

  it(
    'TC-SIS-07 duas instâncias expiram 100 Pedidos vencidos uma única vez, devolvendo Estoque e Cupom, em menos de 60 s',
    async () => {
      const segunda = await amb.novaInstancia();
      const jobs = [amb.app.get(ExpiracaoPrazoJob), segunda.get(ExpiracaoPrazoJob)];

      const cliente = await amb.criarCliente('sis07');
      const adminId = await amb.criarUsuarioInterno('ADMINISTRADOR', 'sis07');
      const produtos = await criarProdutos('sis07', adminId, 8);
      const codigoCupom = `SIS07-${randomUUID()}`;
      const cupomId = await amb.id(
        `INSERT INTO cupons (codigo, tipo, valor_centavos, valido_de, valido_ate, limite_usos, acumula_com_promocao, criado_por_id)
         VALUES ($1, 'VALOR_FIXO', $2, now() - interval '1 day', now() + interval '1 day', 100, true, $3) RETURNING id`,
        [codigoCupom, DESCONTO, adminId],
      );
      const cupom = { id: cupomId, codigo: codigoCupom };

      const vencidos: PedidoSemente[] = [];
      for (let i = 0; i < 100; i++) {
        const itens = [
          { produtoId: produtos[i % 8]!, quantidade: 1 + (i % 3) },
          { produtoId: produtos[(i + 3) % 8]!, quantidade: 1 },
        ];
        vencidos.push(
          await criarPedidoVencido(cliente.id, i % 4 === 3 ? 'BOLETO' : 'PIX', itens, {
            ...(i % 10 === 0 ? { cupom } : {}),
            comPagamento: i % 3 !== 2,
          }),
        );
      }
      const ids = vencidos.map((p) => p.id);
      const comCupom = vencidos.filter((p) => p.comCupom).map((p) => p.id);
      const comPagamento = vencidos.filter((p) => p.pagamentoId).map((p) => p.pagamentoId!);
      expect(comCupom).toHaveLength(10);
      expect(await amb.contar('SELECT usos AS n FROM cupons WHERE id = $1', [cupomId])).toBe(10);

      // Pedido também vencido, mas aprovado por webhook antes do job: fica Pago.
      const itensPago = [
        { produtoId: produtos[0]!, quantidade: 2 },
        { produtoId: produtos[1]!, quantidade: 1 },
      ];
      const pago = await criarPedidoVencido(cliente.id, 'PIX', itensPago, { comPagamento: true });
      await amb.enviarWebhook(amb.evento('PAGAMENTO_APROVADO', pago.referencia!, pago.totalCentavos)).expect(200);
      expect(await amb.statusPedido(pago.id)).toBe('PAGO');

      // As duas instâncias rodam o job ao mesmo tempo (o banco pode ter vencidos de outras suítes).
      const inicio = Date.now();
      const cancelados = await Promise.all(jobs.map((job) => job.processarLote()));
      const duracao = Date.now() - inicio;
      expect(duracao).toBeLessThan(60_000);
      expect(cancelados[0]! + cancelados[1]!).toBeGreaterThanOrEqual(100);

      // Os 100 vencidos Cancelados; o Pago intacto.
      expect(
        await amb.banco.query(
          'SELECT status, motivo_cancelamento, count(*)::int AS n, count(cancelado_em)::int AS com_data FROM pedidos WHERE id = ANY($1::uuid[]) GROUP BY status, motivo_cancelamento',
          [ids],
        ),
      ).toEqual([{ status: 'CANCELADO', motivo_cancelamento: MOTIVO, n: 100, com_data: 100 }]);
      expect(
        await amb.banco.query('SELECT status, cancelado_em FROM pedidos WHERE id = $1', [pago.id]),
      ).toEqual([{ status: 'PAGO', cancelado_em: null }]);
      expect(await amb.statusPagamento(pago.pagamentoId!)).toBe('APROVADO');

      // Pagamentos pendentes viram EXPIRADO.
      expect(
        await amb.banco.query(
          'SELECT status, count(*)::int AS n FROM pagamentos WHERE pedido_id = ANY($1::uuid[]) GROUP BY status',
          [ids],
        ),
      ).toEqual([{ status: 'EXPIRADO', n: comPagamento.length }]);

      // Exatamente 1 DEVOLUCAO por item, com a quantidade do item; nenhuma para o Pedido Pago.
      expect(
        await amb.banco.query(
          `SELECT i.pedido_id, i.produto_id, i.quantidade, count(m.id)::int AS devolucoes, sum(m.quantidade)::int AS devolvido
           FROM itens_pedido i LEFT JOIN movimentacoes_estoque m
             ON m.pedido_id = i.pedido_id AND m.produto_id = i.produto_id AND m.tipo = 'DEVOLUCAO'
           WHERE i.pedido_id = ANY($1::uuid[])
           GROUP BY i.pedido_id, i.produto_id, i.quantidade
           HAVING count(m.id) <> 1 OR sum(m.quantidade) IS DISTINCT FROM i.quantidade`,
          [ids],
        ),
      ).toEqual([]);
      expect(
        await amb.contar(
          "SELECT count(*) AS n FROM movimentacoes_estoque WHERE tipo = 'DEVOLUCAO' AND pedido_id = ANY($1::uuid[])",
          [ids],
        ),
      ).toBe(200);
      expect(
        await amb.contar("SELECT count(*) AS n FROM movimentacoes_estoque WHERE tipo = 'DEVOLUCAO' AND pedido_id = $1", [
          pago.id,
        ]),
      ).toBe(0);

      // Invariante: estoque = soma das Movimentações; só a reserva do Pedido Pago continua fora.
      expect(
        await amb.banco.query(
          `SELECT p.id, p.estoque, (SELECT sum(m.quantidade)::int FROM movimentacoes_estoque m WHERE m.produto_id = p.id) AS soma
           FROM produtos p WHERE p.id = ANY($1::uuid[]) AND p.estoque IS DISTINCT FROM (SELECT sum(m.quantidade) FROM movimentacoes_estoque m WHERE m.produto_id = p.id)`,
          [produtos],
        ),
      ).toEqual([]);
      const estoques = (await amb.banco.query('SELECT id, estoque FROM produtos WHERE id = ANY($1::uuid[])', [
        produtos,
      ])) as Array<{ id: string; estoque: number }>;
      const esperado = (id: string) => ESTOQUE_INICIAL - (itensPago.find((i) => i.produtoId === id)?.quantidade ?? 0);
      expect(Object.fromEntries(estoques.map((p) => [p.id, p.estoque]))).toEqual(
        Object.fromEntries(produtos.map((id) => [id, esperado(id)])),
      );

      // Cupom devolvido uma única vez por Pedido.
      expect(
        await amb.contar(
          'SELECT count(*) AS n FROM usos_cupom WHERE pedido_id = ANY($1::uuid[]) AND devolvido_em IS NOT NULL',
          [comCupom],
        ),
      ).toBe(10);
      expect(await amb.contar('SELECT count(*) AS n FROM usos_cupom WHERE cupom_id = $1', [cupomId])).toBe(10);
      expect(await amb.contar('SELECT usos AS n FROM cupons WHERE id = $1', [cupomId])).toBe(0);

      // 100 Históricos SISTEMA e 100 eventos de cancelamento no outbox, sem duplicata.
      expect(
        await amb.banco.query(
          `SELECT status_anterior, status_novo, autor_id, observacao, count(*)::int AS n, count(DISTINCT pedido_id)::int AS pedidos
           FROM historico_pedido WHERE pedido_id = ANY($1::uuid[]) AND autor_papel = 'SISTEMA'
           GROUP BY status_anterior, status_novo, autor_id, observacao`,
          [ids],
        ),
      ).toEqual([
        { status_anterior: 'AGUARDANDO_PAGAMENTO', status_novo: 'CANCELADO', autor_id: null, observacao: MOTIVO, n: 100, pedidos: 100 },
      ]);
      expect(
        await amb.banco.query(
          `SELECT tipo, agregado_tipo, payload->>'statusAnterior' AS anterior, payload->>'statusNovo' AS novo,
             count(*)::int AS n, count(DISTINCT agregado_id)::int AS pedidos
           FROM outbox_eventos WHERE agregado_id = ANY($1::uuid[]) GROUP BY 1, 2, 3, 4`,
          [ids],
        ),
      ).toEqual([
        { tipo: 'PEDIDO_STATUS_ALTERADO', agregado_tipo: 'PEDIDO', anterior: 'AGUARDANDO_PAGAMENTO', novo: 'CANCELADO', n: 100, pedidos: 100 },
      ]);
      expect(
        await amb.banco.query(
          "SELECT payload->>'statusNovo' AS novo FROM outbox_eventos WHERE agregado_id = $1",
          [pago.id],
        ),
      ).toEqual([{ novo: 'PAGO' }]);
      expect(
        await amb.contar(
          "SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1 AND status_novo = 'CANCELADO'",
          [pago.id],
        ),
      ).toBe(0);
    },
    180_000,
  );
});
