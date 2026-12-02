/**
 * Aceite do Marco 2 (M2-BE-03/04): revisão e criação de Pedido contra o PostgreSQL real.
 * TC-PED-02, TC-PED-03, TC-PED-04, TC-PED-07 e TC-PED-08 (docs/requisitos/casos-de-teste.md).
 * Cada teste cria os próprios Clientes, Produtos e Cupons com dados únicos.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { AmbientePedidos, type ClienteCompra, type EntradaRevisao } from './apoio-pedidos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

/** Hash com formato válido: os bloqueios prévios acontecem antes da comparação. */
const HASH_FICTICIO = 'a'.repeat(64);

executar('Revisão e criação de Pedido (PostgreSQL)', () => {
  const amb = new AmbientePedidos();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 60_000);

  async function contar(sql: string, params: unknown[]): Promise<number> {
    return amb.contar(sql, params);
  }

  async function reservas(produtoIds: string[]): Promise<number> {
    return contar(
      "SELECT count(*) AS n FROM movimentacoes_estoque WHERE produto_id = ANY($1::uuid[]) AND tipo = 'RESERVA'",
      [produtoIds],
    );
  }

  async function revisao(cliente: ClienteCompra, entrada: EntradaRevisao) {
    const resposta = await amb.revisar(cliente.auth, entrada).expect(200);
    return { ...entrada, revisaoHash: resposta.body.revisaoHash as string, revisao: resposta.body };
  }

  async function esperar(condicao: () => Promise<boolean>, rotulo: string): Promise<void> {
    const limite = Date.now() + 10_000;
    while (!(await condicao())) {
      if (Date.now() > limite) throw new Error(`Tempo esgotado esperando: ${rotulo}`);
      await new Promise((resolver) => setTimeout(resolver, 20));
    }
  }

  it('TC-PED-02 recusa Cliente sem e-mail verificado e o 4º Pedido em Aguardando Pagamento sem reservar Estoque', async () => {
    const produto = await amb.criarProduto('ped02', { estoque: 5 });

    // Passo 1: Cliente A sem e-mail verificado.
    const clienteA = await amb.clienteCompra('ped02-a', { verificado: false });
    await amb.adicionarAoCarrinho(clienteA.auth, produto);
    const entradaA: EntradaRevisao = { enderecoEntregaId: clienteA.enderecoId, formaPagamento: 'PIX' };
    const revisaoA = await amb.revisar(clienteA.auth, entradaA).expect(403);
    expect(revisaoA.body.codigo).toBe('EMAIL_NAO_VERIFICADO');
    const criacaoA = await amb
      .criarPedidoHttp(clienteA.auth, { ...entradaA, revisaoHash: HASH_FICTICIO })
      .expect(403);
    expect(criacaoA.body).toMatchObject({ status: 403, codigo: 'EMAIL_NAO_VERIFICADO' });
    expect(await amb.pedidosDoCliente(clienteA.id)).toEqual([]);

    // Passo 2: Cliente B verificado com 3 Pedidos em Aguardando Pagamento.
    const clienteB = await amb.clienteCompra('ped02-b');
    const pendentes: string[] = [];
    for (let i = 0; i < 3; i++) pendentes.push((await amb.criarPedido(clienteB.id, 'PIX')).id);
    await amb.adicionarAoCarrinho(clienteB.auth, produto);
    const entradaB: EntradaRevisao = { enderecoEntregaId: clienteB.enderecoId, formaPagamento: 'PIX' };
    const revisaoB = await amb.revisar(clienteB.auth, entradaB).expect(409);
    expect(revisaoB.body).toMatchObject({ codigo: 'LIMITE_PEDIDOS_PENDENTES', limite: 3 });
    const criacaoB = await amb
      .criarPedidoHttp(clienteB.auth, { ...entradaB, revisaoHash: HASH_FICTICIO })
      .expect(409);
    expect(criacaoB.body).toMatchObject({ status: 409, codigo: 'LIMITE_PEDIDOS_PENDENTES', limite: 3 });
    const listados = (criacaoB.body.pedidosPendentes as Array<{ id: string; numero: number }>).map((p) => p.id);
    expect([...listados].sort()).toEqual([...pendentes].sort());
    expect(criacaoB.body.pedidosPendentes[0]).toEqual({
      id: expect.any(String),
      numero: expect.any(Number),
      totalCentavos: 20000,
      prazoPagamentoEm: expect.any(String),
    });

    // Nenhum Pedido novo e nenhuma Movimentação de Estoque.
    expect([...(await amb.pedidosDoCliente(clienteB.id))].sort()).toEqual([...pendentes].sort());
    expect(await amb.saldos([produto])).toEqual([{ id: produto, estoque: 5, soma: 5 }]);
    expect(await reservas([produto])).toBe(0);
    expect(await amb.itensNoCarrinho(clienteB.id)).toEqual([{ produtoId: produto, quantidade: 1 }]);
  }, 30_000);

  it('TC-PED-03 cria o Pedido de forma atômica com snapshot congelado e desfaz tudo sob falha injetada', async () => {
    const produtoA = await amb.criarProduto('ped03-a', { estoque: 5, precoCentavos: 20000 });
    const produtoB = await amb.criarProduto('ped03-b', { estoque: 5, precoCentavos: 5000 });
    const cupom = await amb.criarCupom('PED03', { tipo: 'VALOR_FIXO', valorCentavos: 1000, limiteUsos: 10 });
    const cliente = await amb.clienteCompra('ped03');
    await amb.adicionarAoCarrinho(cliente.auth, produtoA, 2);
    await amb.adicionarAoCarrinho(cliente.auth, produtoB, 1);
    const { revisao: valores, ...corpo } = await revisao(cliente, {
      enderecoEntregaId: cliente.enderecoId,
      formaPagamento: 'PIX',
      cupomCodigo: cupom.codigo,
    });
    expect(valores).toMatchObject({ subtotalCentavos: 45000, descontoCupomCentavos: 1000 });
    const chave = randomUUID();

    // Recálculo no servidor: o corpo não aceita totais vindos do cliente.
    await amb.criarPedidoHttp(cliente.auth, { ...corpo, totalCentavos: 1 }, chave).expect(400);

    // Passo 3 (antes do 1, para provar o rollback com o Carrinho cheio): a falha é
    // injetada na Movimentação do segundo Produto, depois da Reserva do primeiro e da
    // baixa do segundo. Gatilho e função são do teste e saem no finally.
    const [, ultimo] = [produtoA, produtoB].sort((a, b) => a.localeCompare(b));
    const funcao = `public.falha_e2e_ped03_${amb.sufixo}`;
    const gatilho = `tg_falha_e2e_ped03_${amb.sufixo}`;
    try {
      await amb.banco.query(
        `CREATE FUNCTION ${funcao}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha injetada pelo e2e TC-PED-03'; END $$`,
      );
      await amb.banco.query(
        `CREATE TRIGGER ${gatilho} AFTER INSERT ON movimentacoes_estoque FOR EACH ROW WHEN (NEW.produto_id = '${ultimo}'::uuid) EXECUTE FUNCTION ${funcao}()`,
      );
      const falha = await amb.criarPedidoHttp(cliente.auth, corpo, chave).expect(500);
      expect(falha.body).toMatchObject({ status: 500, codigo: 'ERRO_INTERNO' });
    } finally {
      await amb.banco.query(`DROP TRIGGER IF EXISTS ${gatilho} ON movimentacoes_estoque`);
      await amb.banco.query(`DROP FUNCTION IF EXISTS ${funcao}()`);
    }
    expect(await amb.pedidosDoCliente(cliente.id)).toEqual([]);
    expect(await amb.saldos([produtoA, produtoB])).toEqual(
      [
        { id: produtoA, estoque: 5, soma: 5 },
        { id: produtoB, estoque: 5, soma: 5 },
      ].sort((a, b) => (a.id < b.id ? -1 : 1)),
    );
    expect(await reservas([produtoA, produtoB])).toBe(0);
    expect(await amb.banco.query('SELECT usos FROM cupons WHERE id = $1', [cupom.id])).toEqual([{ usos: 0 }]);
    expect(await contar('SELECT count(*) AS n FROM usos_cupom WHERE cupom_id = $1', [cupom.id])).toBe(0);
    expect(await contar('SELECT count(*) AS n FROM idempotency_keys WHERE usuario_id = $1', [cliente.id])).toBe(0);
    expect(await amb.itensNoCarrinho(cliente.id)).toEqual(
      [
        { produtoId: produtoA, quantidade: 2 },
        { produtoId: produtoB, quantidade: 1 },
      ].sort((a, b) => (a.produtoId < b.produtoId ? -1 : 1)),
    );

    // Passo 1: a mesma chave, sem a falha, cria o Pedido completo.
    const criado = await amb.criarPedidoHttp(cliente.auth, corpo, chave).expect(201);
    expect(criado.headers['idempotency-key']).toBe(chave);
    const pedido = criado.body;
    expect(pedido).toMatchObject({
      status: 'AGUARDANDO_PAGAMENTO',
      formaPagamento: 'PIX',
      subtotalCentavos: valores.subtotalCentavos,
      descontoCupomCentavos: valores.descontoCupomCentavos,
      freteCentavos: valores.freteCentavos,
      totalCentavos: valores.totalCentavos,
      cupomCodigo: cupom.codigo,
      historico: [{ statusAnterior: null, statusNovo: 'AGUARDANDO_PAGAMENTO', autorPapel: 'CLIENTE' }],
    });
    expect(pedido.itens).toHaveLength(2);
    expect(new Date(pedido.prazoPagamentoEm).getTime() - new Date(pedido.criadoEm).getTime()).toBe(
      30 * 60 * 1000,
    );
    expect(await amb.pedidosDoCliente(cliente.id)).toEqual([pedido.id]);
    const movimentacoes = (await amb.banco.query(
      "SELECT produto_id, quantidade FROM movimentacoes_estoque WHERE pedido_id = $1 AND tipo = 'RESERVA' ORDER BY produto_id",
      [pedido.id],
    )) as Array<{ produto_id: string; quantidade: number }>;
    expect(movimentacoes).toEqual(
      [
        { produto_id: produtoA, quantidade: -2 },
        { produto_id: produtoB, quantidade: -1 },
      ].sort((a, b) => (a.produto_id < b.produto_id ? -1 : 1)),
    );
    expect(await amb.saldos([produtoA, produtoB])).toEqual(
      [
        { id: produtoA, estoque: 3, soma: 3 },
        { id: produtoB, estoque: 4, soma: 4 },
      ].sort((a, b) => (a.id < b.id ? -1 : 1)),
    );
    expect(await amb.banco.query('SELECT usos FROM cupons WHERE id = $1', [cupom.id])).toEqual([{ usos: 1 }]);
    expect(
      await amb.banco.query('SELECT pedido_id, desconto_centavos FROM usos_cupom WHERE cupom_id = $1', [cupom.id]),
    ).toEqual([{ pedido_id: pedido.id, desconto_centavos: '1000' }]);
    expect(await contar('SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1', [pedido.id])).toBe(1);
    expect(await amb.itensNoCarrinho(cliente.id)).toEqual([]);

    // Passo 2: preço e Endereço mudam depois; o Pedido mantém a cópia congelada.
    await amb.alterarPreco(produtoA, 99900);
    await amb.banco.query("UPDATE enderecos_entrega SET logradouro = 'Rua Alterada', numero = '999' WHERE id = $1", [
      cliente.enderecoId,
    ]);
    const detalhe = await amb.http().get(`/v1/pedidos/${pedido.id}`).set('Authorization', cliente.auth).expect(200);
    expect(detalhe.body).toMatchObject({
      subtotalCentavos: pedido.subtotalCentavos,
      totalCentavos: pedido.totalCentavos,
      enderecoEntrega: { logradouro: 'Rua Teste', numero: '123' },
    });
    expect(detalhe.body.itens).toEqual(pedido.itens);
  }, 30_000);

  it('TC-PED-04 responde 409 com as alterações quando o preço muda, 409 de Estoque só quando ele não atende e cria o Pedido se o Estoque ainda atende', async () => {
    const produtoA = await amb.criarProduto('ped04-a', { estoque: 2, precoCentavos: 50000 });
    const produtoB = await amb.criarProduto('ped04-b', { estoque: 5, precoCentavos: 10000 });
    const cliente = await amb.clienteCompra('ped04');
    await amb.adicionarAoCarrinho(cliente.auth, produtoA, 1);
    await amb.adicionarAoCarrinho(cliente.auth, produtoB, 1);
    const entrada: EntradaRevisao = { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'PIX' };

    const semEfeito = async (estoqueA: number) => {
      expect(await amb.pedidosDoCliente(cliente.id)).toEqual([]);
      expect(await reservas([produtoA, produtoB])).toBe(0);
      const saldos = await amb.saldos([produtoA, produtoB]);
      expect(saldos.find((s) => s.id === produtoA)).toEqual({ id: produtoA, estoque: estoqueA, soma: estoqueA });
      expect(saldos.find((s) => s.id === produtoB)).toEqual({ id: produtoB, estoque: 5, soma: 5 });
      expect(await contar('SELECT count(*) AS n FROM idempotency_keys WHERE usuario_id = $1', [cliente.id])).toBe(0);
    };

    // Passos 1 e 2: preço de A sobe de R$ 500,00 para R$ 550,00 depois da revisão; o 409 compara
    // com o retrato guardado no servidor (RN-PED-06).
    const { revisao: valores, ...corpo } = await revisao(cliente, entrada);
    expect(valores.subtotalCentavos).toBe(60000);
    await amb.alterarPreco(produtoA, 55000);
    const preco = await amb.criarPedidoHttp(cliente.auth, corpo).expect(409);
    expect(preco.body).toMatchObject({
      status: 409,
      codigo: 'VALORES_ALTERADOS',
      novosValores: { subtotalCentavos: 65000, descontoCupomCentavos: 0 },
    });
    const novos = preco.body.novosValores;
    expect(novos.totalCentavos).toBe(novos.subtotalCentavos - novos.descontoCupomCentavos + novos.freteCentavos);
    expect(novos.alteracoes).toEqual(
      expect.arrayContaining([
        {
          produtoId: produtoA,
          motivo: 'Preço aumentou',
          precoAnteriorCentavos: 50000,
          precoAtualCentavos: 55000,
        },
      ]),
    );
    expect(novos.alteracoes.some((a: { produtoId: string | null }) => a.produtoId === produtoB)).toBe(false);
    await semEfeito(2);

    // Passo 3: com o preço de volta, o Estoque de A vai a 0 depois da revisão.
    await amb.alterarPreco(produtoA, 50000);
    const { revisao: _valores, ...corpoEstoque } = await revisao(cliente, entrada);
    await amb.ajustarEstoque(produtoA, 0);
    const estoque = await amb.criarPedidoHttp(cliente.auth, corpoEstoque).expect(409);
    expect(estoque.body).toMatchObject({
      status: 409,
      codigo: 'ESTOQUE_INSUFICIENTE',
      itensSemEstoque: [{ produtoId: produtoA, quantidadeSolicitada: 1, estoqueDisponivel: 0 }],
    });
    await semEfeito(0);
    expect(await amb.itensNoCarrinho(cliente.id)).toHaveLength(2);

    // Passo 4: o Estoque de A muda de 2 para 1 depois da revisão, mas ainda atende: o hash não
    // inclui o Estoque e o Pedido é criado (RN-PED-06 lida como "Estoque insuficiente").
    await amb.ajustarEstoque(produtoA, 2);
    const hash = await amb.revisaoHash(cliente.id, entrada);
    await amb.ajustarEstoque(produtoA, 1);
    const criado = await amb.criarPedidoHttp(cliente.auth, { ...entrada, revisaoHash: hash }).expect(201);
    expect(criado.body).toMatchObject({ status: 'AGUARDANDO_PAGAMENTO', subtotalCentavos: 60000 });
    expect(await amb.pedidosDoCliente(cliente.id)).toEqual([criado.body.id]);
    expect(await amb.estoque(produtoA)).toBe(0);
  }, 30_000);

  it('TC-PED-07 sem Idempotency-Key responde 400 e a repetição com a mesma chave e corpo devolve o mesmo Pedido e Pagamento', async () => {
    const produto = await amb.criarProduto('ped07', { estoque: 5 });
    const cliente = await amb.clienteCompra('ped07');
    await amb.adicionarAoCarrinho(cliente.auth, produto);
    const { revisao: _valores, ...corpo } = await revisao(cliente, {
      enderecoEntregaId: cliente.enderecoId,
      formaPagamento: 'PIX',
    });

    // Passo 1: sem cabeçalho.
    const semChave = await amb.criarPedidoHttp(cliente.auth, corpo, null).expect(400);
    expect(semChave.body).toMatchObject({ status: 400, codigo: 'IDEMPOTENCY_KEY_AUSENTE' });
    expect(await amb.pedidosDoCliente(cliente.id)).toEqual([]);

    // Passos 2 e 3: mesma chave e mesmo corpo depois do término.
    const chave = randomUUID();
    const primeira = await amb.criarPedidoHttp(cliente.auth, corpo, chave).expect(201);
    const repeticao = await amb.criarPedidoHttp(cliente.auth, corpo, chave).expect(201);
    expect(repeticao.body).toEqual(primeira.body);
    expect(repeticao.headers['idempotency-key']).toBe(chave);
    expect(await amb.pedidosDoCliente(cliente.id)).toEqual([primeira.body.id]);
    expect(await reservas([produto])).toBe(1);
    expect(await amb.saldos([produto])).toEqual([{ id: produto, estoque: 4, soma: 4 }]);

    // Passo 4: o mesmo no endpoint de criar Pagamento.
    const pedido = primeira.body.id as string;
    const pagamentoSemChave = await amb
      .http()
      .post(`/v1/pedidos/${pedido}/pagamentos`)
      .set('Authorization', cliente.auth)
      .send({ forma: 'PIX' })
      .expect(400);
    expect(pagamentoSemChave.body.codigo).toBe('IDEMPOTENCY_KEY_AUSENTE');
    const chavePagamento = randomUUID();
    const pagamento = await amb.criarPagamento(cliente.auth, pedido, { forma: 'PIX' }, chavePagamento).expect(201);
    const pagamentoRepetido = await amb
      .criarPagamento(cliente.auth, pedido, { forma: 'PIX' }, chavePagamento)
      .expect(201);
    expect(pagamentoRepetido.body).toEqual(pagamento.body);
    expect(await contar('SELECT count(*) AS n FROM pagamentos WHERE pedido_id = $1', [pedido])).toBe(1);
  }, 30_000);

  it('TC-PED-08 mesma chave com corpo diferente responde 422 e a chamada simultânea em andamento responde 409', async () => {
    const produtoA = await amb.criarProduto('ped08-a', { estoque: 5 });
    const produtoB = await amb.criarProduto('ped08-b', { estoque: 5 });
    const cliente = await amb.clienteCompra('ped08');
    await amb.adicionarAoCarrinho(cliente.auth, produtoA);
    const entrada: EntradaRevisao = { enderecoEntregaId: cliente.enderecoId, formaPagamento: 'PIX' };
    const { revisao: _valores, ...corpo } = await revisao(cliente, entrada);

    // Passos 1 e 2: a quantidade mora no Carrinho, não no corpo do POST; o corpo
    // diferente é a forma de pagamento.
    const k2 = randomUUID();
    const criado = await amb.criarPedidoHttp(cliente.auth, corpo, k2).expect(201);
    const diferente = await amb
      .criarPedidoHttp(cliente.auth, { ...corpo, formaPagamento: 'BOLETO' }, k2)
      .expect(422);
    expect(diferente.body).toMatchObject({ status: 422, codigo: 'IDEMPOTENCIA_CORPO_DIFERENTE' });
    expect(await amb.pedidosDoCliente(cliente.id)).toEqual([criado.body.id]);

    // Passo 3: a primeira requisição com K3 fica presa na trava do Carrinho (segurada
    // por esta conexão) já com a trava de idempotência; a segunda chega nesse intervalo.
    await amb.adicionarAoCarrinho(cliente.auth, produtoB);
    const { revisao: _outros, ...corpoK3 } = await revisao(cliente, entrada);
    const k3 = randomUUID();
    const trava = amb.banco.createQueryRunner();
    await trava.connect();
    let primeira: Promise<Response> | undefined;
    try {
      await trava.startTransaction();
      await trava.query('SELECT id FROM carrinhos WHERE cliente_id = $1 FOR UPDATE', [cliente.id]);
      const [linhaPid] = (await trava.query('SELECT pg_backend_pid() AS pid')) as Array<{ pid: number }>;
      const pid = linhaPid!.pid;
      primeira = amb.criarPedidoHttp(cliente.auth, corpoK3, k3).then((r) => r);
      await esperar(
        async () =>
          (
            (await amb.banco.query('SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [
              pid,
            ])) as unknown[]
          ).length > 0,
        'primeira requisição bloqueada na trava do Carrinho',
      );
      const segunda = await amb.criarPedidoHttp(cliente.auth, corpoK3, k3).expect(409);
      expect(segunda.body).toMatchObject({ status: 409, codigo: 'IDEMPOTENCIA_EM_ANDAMENTO' });
    } finally {
      if (trava.isTransactionActive) await trava.commitTransaction();
      await trava.release();
    }
    const concluida = await primeira!;
    expect(concluida.status).toBe(201);
    const replay = await amb.criarPedidoHttp(cliente.auth, corpoK3, k3).expect(201);
    expect(replay.body.id).toBe(concluida.body.id);
    expect([...(await amb.pedidosDoCliente(cliente.id))].sort()).toEqual(
      [criado.body.id as string, concluida.body.id as string].sort(),
    );
    expect(await reservas([produtoA, produtoB])).toBe(2);
  }, 30_000);
});
