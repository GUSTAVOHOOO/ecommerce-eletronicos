/**
 * Aceite do Marco 2 (M2-BE-04): concorrência real no PostgreSQL na criação de Pedido.
 * TC-PED-05 (Estoque e ausência de deadlock) e TC-PED-06 (Cupom LIMITADO1/UNICO15).
 *
 * Limites que poderiam mascarar o resultado:
 * - 3 Pedidos em Aguardando Pagamento por Cliente: o vencedor de cada rodada tem o
 *   Pedido vencido e cancelado pelo job de expiração antes da rodada seguinte, o que
 *   também devolve a unidade (DEVOLUCAO) e mantém o invariante de Estoque.
 * - 300 requisições por minuto por usuário (e por IP sem sessão) e 10 criações de
 *   Pedido por minuto por usuário (D-52): Carrinho por SQL e revisão calculada uma vez
 *   por Cliente; nas rodadas só o POST /v1/pedidos passa pela API e o storage do
 *   throttler é reiniciado entre rodadas dos testes de carga (100 rodadas / 10 ondas)
 *   para o rate limit de D-52 não mascarar a disputa no banco. Toda resposta 429
 *   (LIMITE_REQUISICOES_EXCEDIDO) reprova o teste.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { STORAGE_LIMITE_TAXA } from '../src/common/rate-limit/limite-global.service.js';
import { AmbientePedidos, type ClienteCompra, type ItemCarrinhoTeste } from './apoio-pedidos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

interface Comprador extends ClienteCompra {
  corpo: { enderecoEntregaId: string; formaPagamento: 'PIX'; cupomCodigo?: string; revisaoHash: string };
}

executar('Concorrência na criação de Pedido (PostgreSQL)', () => {
  const amb = new AmbientePedidos();

  beforeAll(() => amb.iniciar(), 60_000);
  afterAll(() => amb.encerrar(), 120_000);

  /** Clientes verificados com Carrinho por SQL e a revisão (hash) já calculada. */
  async function compradores(
    rotulo: string,
    quantidade: number,
    itens: (indice: number) => ItemCarrinhoTeste[],
    cupomCodigo?: string,
  ): Promise<Comprador[]> {
    const lista: Comprador[] = [];
    for (let i = 0; i < quantidade; i++) {
      const cliente = await amb.clienteCompra(`${rotulo}-${i}`);
      await amb.encherCarrinho(cliente.id, itens(i));
      const entrada = {
        enderecoEntregaId: cliente.enderecoId,
        formaPagamento: 'PIX' as const,
        ...(cupomCodigo ? { cupomCodigo } : {}),
      };
      lista.push({ ...cliente, corpo: { ...entrada, revisaoHash: await amb.revisaoHash(cliente.id, entrada) } });
    }
    return lista;
  }

  /** Dispara todas as criações juntas, cada uma com a sua Idempotency-Key. */
  function disparar(lista: Comprador[]): Promise<Response[]> {
    return Promise.all(lista.map((c) => amb.criarPedidoHttp(c.auth, c.corpo, randomUUID()).then((r) => r)));
  }

  function semErroDeInfra(respostas: Response[]): void {
    for (const r of respostas) {
      expect(r.status).toBeLessThan(500);
      expect(r.status).not.toBe(429);
      expect(r.body.codigo).not.toBe('LIMITE_PEDIDOS_PENDENTES');
    }
  }

  /** Cliente do Pedido (o detalhe do Pedido não expõe o Cliente). */
  function dono(pedidoId: string): Promise<string> {
    return amb.id('SELECT cliente_id AS id FROM pedidos WHERE id = $1', [pedidoId]);
  }

  async function invariante(produtoIds: string[]): Promise<void> {
    for (const saldo of await amb.saldos(produtoIds)) {
      expect(saldo.estoque).toBeGreaterThanOrEqual(0);
      expect(saldo.soma).toBe(saldo.estoque);
    }
  }

  it('TC-PED-05 10 Clientes pela última unidade em 100 rodadas: 1 criado e 9 x 409, sem sobrevenda', async () => {
    const inicio = Date.now();
    const p1 = await amb.criarProduto('ped05-p1', { estoque: 1 });
    const clientes = await compradores('ped05-p1', 10, () => [{ produtoId: p1, quantidade: 1 }]);

    for (let rodada = 1; rodada <= 100; rodada++) {
      (amb.app.get(STORAGE_LIMITE_TAXA) as { onApplicationShutdown(): void }).onApplicationShutdown();
      const respostas = await disparar(clientes);
      semErroDeInfra(respostas);
      const criados = respostas.filter((r) => r.status === 201);
      const recusados = respostas.filter((r) => r.status === 409);
      expect({ rodada, criados: criados.length, recusados: recusados.length }).toEqual({
        rodada,
        criados: 1,
        recusados: 9,
      });
      for (const r of recusados) expect(r.body.codigo).toBe('ESTOQUE_INSUFICIENTE');
      expect(await amb.saldos([p1])).toEqual([{ id: p1, estoque: 0, soma: 0 }]);

      // Libera a vaga do vencedor: o Pedido vence, a unidade volta e o Carrinho é refeito.
      const pedido = criados[0]!.body.id as string;
      expect(await amb.vencer([pedido])).toBeGreaterThanOrEqual(1);
      expect(await amb.banco.query('SELECT status FROM pedidos WHERE id = $1', [pedido])).toEqual([
        { status: 'CANCELADO' },
      ]);
      await amb.encherCarrinho(await dono(pedido), [{ produtoId: p1, quantidade: 1 }]);
      expect(await amb.saldos([p1])).toEqual([{ id: p1, estoque: 1, soma: 1 }]);
    }
    // 100 Reservas e 100 Devoluções, nenhuma unidade a mais.
    expect(
      await amb.contar("SELECT count(*) AS n FROM movimentacoes_estoque WHERE produto_id = $1 AND tipo = 'RESERVA'", [
        p1,
      ]),
    ).toBe(100);
    await invariante([p1]);
    console.info(`TC-PED-05 (100 rodadas de 10): ${Date.now() - inicio} ms`);
  }, 180_000);

  it('TC-PED-05 50 pares simultâneos [P2, P3] / [P3, P2] terminam sem deadlock nem 5xx', async () => {
    const p2 = await amb.criarProduto('ped05-p2', { estoque: 200 });
    const p3 = await amb.criarProduto('ped05-p3', { estoque: 200 });
    // Metade dos Carrinhos recebe P2 antes de P3 e a outra metade o contrário.
    const clientes = await compradores('ped05-par', 10, (i) =>
      i % 2 === 0
        ? [
            { produtoId: p2, quantidade: 1 },
            { produtoId: p3, quantidade: 1 },
          ]
        : [
            { produtoId: p3, quantidade: 1 },
            { produtoId: p2, quantidade: 1 },
          ],
    );
    let criadosTotal = 0;
    // 10 ondas de 5 pares (10 requisições simultâneas) = 50 pares.
    for (let onda = 1; onda <= 10; onda++) {
      (amb.app.get(STORAGE_LIMITE_TAXA) as { onApplicationShutdown(): void }).onApplicationShutdown();
      const respostas = await disparar(clientes);
      semErroDeInfra(respostas);
      for (const r of respostas) {
        expect([201, 409]).toContain(r.status);
        if (r.status === 409) expect(['VALORES_ALTERADOS', 'ESTOQUE_INSUFICIENTE']).toContain(r.body.codigo);
      }
      const criados = respostas.filter((r) => r.status === 201);
      expect(criados.length).toBeGreaterThanOrEqual(1);
      criadosTotal += criados.length;
      await invariante([p2, p3]);
      await amb.vencer(criados.map((r) => r.body.id as string));
      for (const r of criados) {
        await amb.encherCarrinho(await dono(r.body.id as string), [
          { produtoId: p2, quantidade: 1 },
          { produtoId: p3, quantidade: 1 },
        ]);
      }
    }
    expect(criadosTotal).toBeGreaterThanOrEqual(10);
    expect(await amb.saldos([p2, p3])).toEqual(
      [
        { id: p2, estoque: 200, soma: 200 },
        { id: p3, estoque: 200, soma: 200 },
      ].sort((a, b) => (a.id < b.id ? -1 : 1)),
    );
  }, 120_000);

  it('TC-PED-06 LIMITADO1 com 10 Clientes simultâneos: 1 uso e 9 recusas; a expiração devolve o uso', async () => {
    // Equivalente ao LIMITADO1 do seed: R$ 20,00 fixo, limite total de 1 uso.
    const cupom = await amb.criarCupom('LIMITADO1', { tipo: 'VALOR_FIXO', valorCentavos: 2000, limiteUsos: 1 });
    // Um Produto por Cliente: a disputa é só pelo Cupom, não pela trava do Produto.
    const produtos: string[] = [];
    for (let i = 0; i < 10; i++) produtos.push(await amb.criarProduto(`ped06-l${i}`, { estoque: 5 }));
    const clientes = await compradores('ped06-lim', 10, (i) => [{ produtoId: produtos[i]!, quantidade: 1 }], cupom.codigo);

    const respostas = await disparar(clientes);
    semErroDeInfra(respostas);
    const criados = respostas.filter((r) => r.status === 201);
    const recusados = respostas.filter((r) => r.status !== 201);
    expect(criados).toHaveLength(1);
    expect(recusados).toHaveLength(9);
    for (const r of recusados) expect(r.body).toMatchObject({ status: 422, codigo: 'CUPOM_INVALIDO' });
    expect(criados[0]!.body).toMatchObject({ cupomCodigo: cupom.codigo, descontoCupomCentavos: 2000 });
    expect(await amb.banco.query('SELECT usos FROM cupons WHERE id = $1', [cupom.id])).toEqual([{ usos: 1 }]);
    expect(
      await amb.contar('SELECT count(*) AS n FROM usos_cupom WHERE cupom_id = $1 AND devolvido_em IS NULL', [cupom.id]),
    ).toBe(1);
    await invariante(produtos);

    // Expiração (cancelamento pelo sistema) devolve o uso; outro Cliente consegue usar.
    await amb.vencer([criados[0]!.body.id as string]);
    expect(await amb.banco.query('SELECT usos FROM cupons WHERE id = $1', [cupom.id])).toEqual([{ usos: 0 }]);
    const vencedor = await dono(criados[0]!.body.id as string);
    const outro = clientes.find((c) => c.id !== vencedor)!;
    const novoHash = await amb.revisaoHash(outro.id, outro.corpo);
    await amb.criarPedidoHttp(outro.auth, { ...outro.corpo, revisaoHash: novoHash }).expect(201);
    expect(await amb.banco.query('SELECT usos FROM cupons WHERE id = $1', [cupom.id])).toEqual([{ usos: 1 }]);
    await invariante(produtos);
  }, 60_000);

  it('TC-PED-06 UNICO15 com 5 criações simultâneas do mesmo Cliente: 1 uso; o índice único barra o 2º; devolvido após expiração', async () => {
    // Equivalente ao UNICO15 do seed: 15% com teto de R$ 100,00, um uso por Cliente.
    const cupom = await amb.criarCupom('UNICO15', {
      tipo: 'PERCENTUAL',
      percentual: 15,
      tetoCentavos: 10000,
      limiteUsos: 100,
      umUsoPorCliente: true,
    });
    const produto = await amb.criarProduto('ped06-u', { estoque: 50 });
    const [cliente] = await compradores('ped06-uni', 1, () => [{ produtoId: produto, quantidade: 1 }], cupom.codigo);

    const respostas = await disparar([cliente!, cliente!, cliente!, cliente!, cliente!]);
    semErroDeInfra(respostas);
    const criados = respostas.filter((r) => r.status === 201);
    const recusados = respostas.filter((r) => r.status !== 201);
    expect(criados).toHaveLength(1);
    expect(recusados).toHaveLength(4);
    // O Cliente fica travado (usuarios FOR UPDATE) e o vencedor esvazia o único Carrinho
    // dele: as demais param em CARRINHO_VAZIO antes de chegar ao Cupom.
    for (const r of recusados) expect(['CARRINHO_VAZIO', 'CUPOM_INVALIDO']).toContain(r.body.codigo);
    const pedido = criados[0]!.body.id as string;
    expect(
      await amb.banco.query('SELECT pedido_id FROM usos_cupom WHERE cupom_id = $1 AND devolvido_em IS NULL', [cupom.id]),
    ).toEqual([{ pedido_id: pedido }]);
    expect(await amb.banco.query('SELECT usos FROM cupons WHERE id = $1', [cupom.id])).toEqual([{ usos: 1 }]);

    // O índice uq_usos_cupom_um_por_cliente recusa um 2º uso exclusivo ativo (transação desfeita).
    const outroPedido = (await amb.criarPedido(cliente!.id, 'PIX')).id;
    const tentativa = amb.banco.createQueryRunner();
    await tentativa.connect();
    try {
      await tentativa.startTransaction();
      await expect(
        tentativa.query(
          'INSERT INTO usos_cupom (cupom_id, cliente_id, pedido_id, exclusivo_por_cliente, desconto_centavos) VALUES ($1, $2, $3, true, 100)',
          [cupom.id, cliente!.id, outroPedido],
        ),
      ).rejects.toMatchObject({ driverError: { code: '23505', constraint: 'uq_usos_cupom_um_por_cliente' } });
    } finally {
      if (tentativa.isTransactionActive) await tentativa.rollbackTransaction();
      await tentativa.release();
    }

    // Passo 3: o cancelamento (expiração) devolve o uso e o Cliente volta a usar o UNICO15.
    await amb.vencer([pedido, outroPedido]);
    expect(
      await amb.contar('SELECT count(*) AS n FROM usos_cupom WHERE cupom_id = $1 AND devolvido_em IS NULL', [cupom.id]),
    ).toBe(0);
    expect(await amb.banco.query('SELECT usos FROM cupons WHERE id = $1', [cupom.id])).toEqual([{ usos: 0 }]);
    await amb.encherCarrinho(cliente!.id, [{ produtoId: produto, quantidade: 1 }]);
    const novoHash = await amb.revisaoHash(cliente!.id, cliente!.corpo);
    const novo = await amb.criarPedidoHttp(cliente!.auth, { ...cliente!.corpo, revisaoHash: novoHash }).expect(201);
    expect(novo.body).toMatchObject({ cupomCodigo: cupom.codigo });
    expect(novo.body.descontoCupomCentavos).toBeGreaterThan(0);
    expect(
      await amb.contar('SELECT count(*) AS n FROM usos_cupom WHERE cupom_id = $1 AND devolvido_em IS NULL', [cupom.id]),
    ).toBe(1);
    await invariante([produto]);
  }, 60_000);
});
