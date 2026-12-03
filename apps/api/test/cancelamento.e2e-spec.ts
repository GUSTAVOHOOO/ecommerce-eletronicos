/**
 * Aceite do Marco 3 (X1): cancelamento de Pedido pelo Cliente e pelo Administrador contra o
 * PostgreSQL real. TC-CAN-02, TC-CAN-03, TC-CAN-04 e TC-CAN-05 (docs/requisitos/casos-de-teste.md).
 *
 * Os Pedidos nascem pela criação real (itens, Reservas e uso de Cupom), são pagos no cartão
 * e avançam pelo serviço do Operador Logístico; só as chamadas sob teste passam pela API, para
 * não gastar o limite de 300 requisições por minuto. Toda Movimentação entra pelos caminhos da
 * API, então `produtos.estoque = SUM(movimentacoes_estoque.quantidade)` vale no fim de cada teste.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { STORAGE_LIMITE_TAXA } from '../src/common/rate-limit/limite-global.service.js';
import { AcoesLogisticasService } from '../src/modules/logistica/acoes-logisticas.service.js';
import { AmbientePedidos } from './apoio-pedidos.js';
import type { ClienteTeste } from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const ENVIO = { transportadora: 'CORREIOS', codigoRastreio: 'BR123456789' } as const;
const MOTIVO_ADMIN = 'Avaria confirmada na conferência';

executar('Cancelamento de Pedido (PostgreSQL)', () => {
  const amb = new AmbientePedidos();
  let admin: ClienteTeste;
  let operador: ClienteTeste;
  let acoes: AcoesLogisticasService;

  beforeAll(async () => {
    await amb.iniciar();
    admin = await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', `can-${amb.sufixo}`);
    operador = await amb.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', `can-${amb.sufixo}`);
    acoes = amb.app.get(AcoesLogisticasService);
  }, 60_000);

  afterAll(() => amb.encerrar(), 60_000);

  function cancelarCliente(auth: string, pedidoId: string) {
    return amb.http().post(`/v1/pedidos/${pedidoId}/cancelamento`).set('Authorization', auth).send();
  }

  function cancelarAdmin(auth: string, pedidoId: string, corpo: object = { motivo: MOTIVO_ADMIN }) {
    return amb.http().post(`/v1/admin/pedidos/${pedidoId}/cancelamento`).set('Authorization', auth).send(corpo);
  }

  function expedirHttp(pedidoId: string) {
    return amb
      .http()
      .post(`/v1/operacao/pedidos/${pedidoId}/expedicao`)
      .set('Authorization', operador.auth)
      .send(ENVIO);
  }

  /** Avança o Pedido PAGO pelo serviço do Operador (sem gastar requisições). */
  async function avancar(pedidoId: string, ate: 'EM_SEPARACAO' | 'ENVIADO' | 'ENTREGUE'): Promise<void> {
    await acoes.iniciarSeparacao(operador.id, pedidoId);
    if (ate === 'EM_SEPARACAO') return;
    await acoes.expedir(operador.id, pedidoId, ENVIO);
    if (ate === 'ENVIADO') return;
    await acoes.confirmarEntrega(operador.id, pedidoId);
  }

  /** Tudo o que um cancelamento grava ou devolve, para comparar antes e depois. */
  async function efeitos(pedidoId: string) {
    const [pedido] = (await amb.banco.query(
      'SELECT status, cancelado_em, motivo_cancelamento FROM pedidos WHERE id = $1',
      [pedidoId],
    )) as Array<{ status: string; cancelado_em: Date | null; motivo_cancelamento: string | null }>;
    const contar = (sql: string) => amb.contar(sql, [pedidoId]);
    return {
      ...pedido!,
      historico: await contar('SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1'),
      historicoCancelado: await contar(
        "SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1 AND status_novo = 'CANCELADO'",
      ),
      devolucoes: await contar(
        "SELECT count(*) AS n FROM movimentacoes_estoque WHERE pedido_id = $1 AND tipo = 'DEVOLUCAO'",
      ),
      cuponsDevolvidos: await contar(
        'SELECT count(*) AS n FROM usos_cupom WHERE pedido_id = $1 AND devolvido_em IS NOT NULL',
      ),
      estornos: await contar(
        'SELECT count(*) AS n FROM estornos e JOIN pagamentos p ON p.id = e.pagamento_id WHERE p.pedido_id = $1',
      ),
    };
  }

  async function invariante(produtoIds: string[]): Promise<void> {
    for (const saldo of await amb.saldos(produtoIds)) {
      expect(saldo.estoque).toBeGreaterThanOrEqual(0);
      expect(saldo.soma).toBe(saldo.estoque);
    }
  }

  function usosDoCupom(cupomId: string): Promise<number> {
    return amb.contar('SELECT usos AS n FROM cupons WHERE id = $1', [cupomId]);
  }

  it('TC-CAN-02 Pedido Enviado ou Entregue responde 409 ao Cliente e ao Administrador sem mudar nada', async () => {
    const produto = await amb.criarProduto('can02-a', { estoque: 10 });
    const cliente = await amb.clienteCompra('can02-a');
    const enviado = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 1 }]);
    await avancar(enviado.id, 'ENVIADO');
    const entregue = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 2 }]);
    await avancar(entregue.id, 'ENTREGUE');

    for (const [pedido, status] of [
      [enviado.id, 'ENVIADO'],
      [entregue.id, 'ENTREGUE'],
    ] as const) {
      const antes = await efeitos(pedido);
      expect(antes).toMatchObject({ status, devolucoes: 0, estornos: 0, historicoCancelado: 0 });

      const peloCliente = await cancelarCliente(cliente.auth, pedido).expect(409);
      expect(peloCliente.body).toMatchObject({ status: 409, codigo: 'TRANSICAO_INVALIDA' });
      const peloAdmin = await cancelarAdmin(admin.auth, pedido).expect(409);
      expect(peloAdmin.body).toMatchObject({ status: 409, codigo: 'TRANSICAO_INVALIDA' });

      expect(await efeitos(pedido)).toEqual(antes);
    }
    // Saíram 3 unidades (1 Enviada e 2 Entregues) e nenhuma voltou.
    expect(await amb.estoque(produto)).toBe(7);
    await invariante([produto]);
  });

  it('TC-CAN-02 corrida expedição x cancelamento: em cada rodada exatamente um vence e Pedido Enviado nunca devolve Estoque', async () => {
    const RODADAS = 16;
    const produto = await amb.criarProduto('can02-corrida', { estoque: 100 });
    const cliente = await amb.clienteCompra('can02-corrida');
    const enviados: string[] = [];
    const cancelados: string[] = [];

    for (let rodada = 1; rodada <= RODADAS; rodada++) {
      (amb.app.get(STORAGE_LIMITE_TAXA) as { onApplicationShutdown(): void }).onApplicationShutdown();
      const pedido = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 1 }]);
      await avancar(pedido.id, 'EM_SEPARACAO');
      // Rodadas pares cancelam pelo Cliente; ímpares pelo Administrador (as duas rotas).
      const cancelamento =
        rodada % 2 === 0 ? cancelarCliente(cliente.auth, pedido.id) : cancelarAdmin(admin.auth, pedido.id);
      const [rCancelamento, rExpedicao] = await Promise.all([
        cancelamento.then((r) => r),
        expedirHttp(pedido.id).then((r) => r),
      ]);

      const statuses = [rCancelamento.status, rExpedicao.status].sort();
      expect({ rodada, statuses }).toEqual({ rodada, statuses: [200, 409] });
      const perdedor = rCancelamento.status === 409 ? rCancelamento : rExpedicao;
      expect(perdedor.body).toMatchObject({ status: 409, codigo: 'TRANSICAO_INVALIDA' });

      const depois = { rodada, ...(await efeitos(pedido.id)) };
      if (rExpedicao.status === 200) {
        enviados.push(pedido.id);
        expect(rExpedicao.body.status).toBe('ENVIADO');
        expect(depois).toMatchObject({
          rodada,
          status: 'ENVIADO',
          cancelado_em: null,
          historicoCancelado: 0,
          devolucoes: 0,
          estornos: 0,
        });
      } else {
        cancelados.push(pedido.id);
        expect(rCancelamento.body.status).toBe('CANCELADO');
        expect(depois).toMatchObject({ rodada, status: 'CANCELADO', historicoCancelado: 1, devolucoes: 1, estornos: 1 });
        expect(
          await amb.contar(
            "SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1 AND status_novo = 'ENVIADO'",
            [pedido.id],
          ),
        ).toBe(0);
      }
    }

    // Nenhuma Movimentação de devolução para Pedido que saiu Enviado, em nenhuma rodada.
    expect(
      await amb.contar(
        "SELECT count(*) AS n FROM movimentacoes_estoque WHERE pedido_id = ANY($1::uuid[]) AND tipo = 'DEVOLUCAO'",
        [enviados],
      ),
    ).toBe(0);
    expect(enviados.length + cancelados.length).toBe(RODADAS);
    // Estoque final = inicial - unidades que saíram Enviadas (as canceladas voltaram).
    expect(await amb.estoque(produto)).toBe(100 - enviados.length);
    await invariante([produto]);
    console.info(`TC-CAN-02 corrida (${RODADAS} rodadas): ${enviados.length} Enviado, ${cancelados.length} Cancelado`);
  }, 120_000);

  it('TC-CAN-03 cancelar duas vezes (em paralelo e em sequência) responde 200 sem duplicar devolução, Cupom, Histórico nem Estorno', async () => {
    const produto = await amb.criarProduto('can03-a', { estoque: 10 });
    const cupom = await amb.criarCupom('CAN03', { tipo: 'VALOR_FIXO', valorCentavos: 1000 });
    const cliente = await amb.clienteCompra('can03-a');
    const pedido = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 2 }], cupom.codigo);
    expect(await usosDoCupom(cupom.id)).toBe(1);
    expect(await amb.estoque(produto)).toBe(8);

    // Clique duplo: duas chamadas juntas.
    const paralelas = await Promise.all([
      cancelarCliente(cliente.auth, pedido.id).then((r) => r),
      cancelarCliente(cliente.auth, pedido.id).then((r) => r),
    ]);
    // Depois, em sequência pelo Cliente e pelo Administrador, e os dois juntos.
    const sequencial = await cancelarCliente(cliente.auth, pedido.id);
    const sequencialAdmin = await cancelarAdmin(admin.auth, pedido.id);
    const mistas = await Promise.all([
      cancelarCliente(cliente.auth, pedido.id).then((r) => r),
      cancelarAdmin(admin.auth, pedido.id).then((r) => r),
    ]);
    for (const resposta of [...paralelas, sequencial, sequencialAdmin, ...mistas]) {
      expect(resposta.status).toBe(200);
      expect(resposta.body).toMatchObject({ id: pedido.id, status: 'CANCELADO' });
    }

    expect(await efeitos(pedido.id)).toMatchObject({
      status: 'CANCELADO',
      historicoCancelado: 1,
      devolucoes: 1,
      cuponsDevolvidos: 1,
      estornos: 1,
    });
    expect(
      await amb.banco.query(
        "SELECT quantidade FROM movimentacoes_estoque WHERE pedido_id = $1 AND tipo = 'DEVOLUCAO'",
        [pedido.id],
      ),
    ).toEqual([{ quantidade: 2 }]);
    // O primeiro cancelamento foi do Cliente: só ele está no Histórico.
    expect(
      await amb.banco.query(
        "SELECT autor_papel, autor_id FROM historico_pedido WHERE pedido_id = $1 AND status_novo = 'CANCELADO'",
        [pedido.id],
      ),
    ).toEqual([{ autor_papel: 'CLIENTE', autor_id: cliente.id }]);
    expect(await usosDoCupom(cupom.id)).toBe(0);
    expect(await amb.estornosDoPedido(pedido.id)).toEqual([
      expect.objectContaining({ pagamento_id: pedido.pagamentoId, valor_centavos: pedido.totalCentavos }),
    ]);
    expect(await amb.estoque(produto)).toBe(10);
    await invariante([produto]);
  });

  it('TC-CAN-04 Administrador sem motivo ou com motivo curto recebe 400; com motivo, ele vai ao Histórico e a motivo_cancelamento', async () => {
    const produto = await amb.criarProduto('can04-a', { estoque: 10 });
    const cupom = await amb.criarCupom('CAN04', { tipo: 'VALOR_FIXO', valorCentavos: 500 });
    const cliente = await amb.clienteCompra('can04-a');
    const pedido = await amb.pedidoPagoNoCartao(cliente, [{ produtoId: produto, quantidade: 1 }], cupom.codigo);
    await avancar(pedido.id, 'EM_SEPARACAO');
    const antes = await efeitos(pedido.id);
    expect(antes.status).toBe('EM_SEPARACAO');

    for (const corpo of [{}, { motivo: '' }, { motivo: '1234' }, { motivo: '          ' }, { motivo: '  abc  ' }]) {
      const resposta = await cancelarAdmin(admin.auth, pedido.id, corpo).expect(400);
      expect(resposta.body).toMatchObject({ status: 400, codigo: 'VALIDACAO_ENTRADA' });
      expect(await efeitos(pedido.id)).toEqual(antes);
    }

    // Espaços nas pontas caem no trim do schema: o motivo gravado é o texto exato.
    const resposta = await cancelarAdmin(admin.auth, pedido.id, { motivo: `  ${MOTIVO_ADMIN}  ` }).expect(200);
    expect(resposta.body).toMatchObject({
      id: pedido.id,
      status: 'CANCELADO',
      motivoCancelamento: MOTIVO_ADMIN,
      cliente: expect.objectContaining({ id: cliente.id }),
    });
    expect(resposta.body.historico.at(-1)).toMatchObject({
      statusAnterior: 'EM_SEPARACAO',
      statusNovo: 'CANCELADO',
      autorPapel: 'ADMINISTRADOR',
      observacao: MOTIVO_ADMIN,
    });
    expect(
      await amb.banco.query(
        "SELECT autor_id, autor_papel, observacao FROM historico_pedido WHERE pedido_id = $1 AND status_novo = 'CANCELADO'",
        [pedido.id],
      ),
    ).toEqual([{ autor_id: admin.id, autor_papel: 'ADMINISTRADOR', observacao: MOTIVO_ADMIN }]);
    expect(await efeitos(pedido.id)).toMatchObject({
      status: 'CANCELADO',
      motivo_cancelamento: MOTIVO_ADMIN,
      devolucoes: 1,
      cuponsDevolvidos: 1,
      estornos: 1,
    });
    // RN-CAN-02: o mesmo motivo segue no Estorno, solicitado pelo Administrador.
    expect(await amb.estornosDoPedido(pedido.id)).toEqual([
      expect.objectContaining({ motivo: MOTIVO_ADMIN, solicitado_por_id: admin.id }),
    ]);
    expect(await usosDoCupom(cupom.id)).toBe(0);
    await invariante([produto]);
  });

  it('TC-CAN-05 Operador Logístico recebe 403 nas duas rotas de cancelamento em todos os Status', async () => {
    const produto = await amb.criarProduto('can05-a', { estoque: 20 });
    const cliente = await amb.clienteCompra('can05-a');
    const item = [{ produtoId: produto, quantidade: 1 }];
    const aguardando = (await amb.criarPedido(cliente.id, 'PIX')).id;
    const pago = (await amb.pedidoPagoNoCartao(cliente, item)).id;
    const emSeparacao = (await amb.pedidoPagoNoCartao(cliente, item)).id;
    await avancar(emSeparacao, 'EM_SEPARACAO');
    const enviado = (await amb.pedidoPagoNoCartao(cliente, item)).id;
    await avancar(enviado, 'ENVIADO');
    const entregue = (await amb.pedidoPagoNoCartao(cliente, item)).id;
    await avancar(entregue, 'ENTREGUE');
    const cancelado = (await amb.pedidoPagoNoCartao(cliente, item)).id;
    await cancelarCliente(cliente.auth, cancelado).expect(200);

    const pedidos = {
      AGUARDANDO_PAGAMENTO: aguardando,
      PAGO: pago,
      EM_SEPARACAO: emSeparacao,
      ENVIADO: enviado,
      ENTREGUE: entregue,
      CANCELADO: cancelado,
    };
    for (const [status, pedidoId] of Object.entries(pedidos)) {
      const antes = await efeitos(pedidoId);
      expect(antes.status).toBe(status);
      const rotaCliente = await cancelarCliente(operador.auth, pedidoId).expect(403);
      expect(rotaCliente.body).toMatchObject({ status: 403, codigo: 'ACESSO_NEGADO' });
      const rotaAdmin = await cancelarAdmin(operador.auth, pedidoId).expect(403);
      expect(rotaAdmin.body).toMatchObject({ status: 403, codigo: 'ACESSO_NEGADO' });
      expect(await efeitos(pedidoId)).toEqual(antes);
    }

    // O 403 é do papel, não de sessão inválida: o mesmo token inicia a separação do Pedido Pago.
    const separacao = await amb
      .http()
      .post(`/v1/operacao/pedidos/${pago}/separacao`)
      .set('Authorization', operador.auth)
      .send()
      .expect(200);
    expect(separacao.body.status).toBe('EM_SEPARACAO');
    await invariante([produto]);
  });
});
