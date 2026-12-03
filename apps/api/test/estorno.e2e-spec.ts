/**
 * Aceite do Marco 3 (X1): Estorno, retentativa e aprovação tardia contra o PostgreSQL real.
 * TC-PAG-06, TC-PAG-07, TC-SIS-06 e TC-NOT-03 (docs/requisitos/casos-de-teste.md).
 *
 * O Gateway Simulado da suíte recebe um emissor que só CAPTURA os webhooks de Estorno. O
 * setup-e2e-env desliga GATEWAY_SIMULADO_EMITIR_WEBHOOKS, e com ele a fábrica do módulo entrega
 * o simulador sem emissor; por isso o provider trocado é o do Gateway (com o emissor de
 * captura), e não só o do emissor. O teste entrega cada evento capturado por POST assinado
 * (supertest) na própria app, passando pelo HMAC, pela deduplicação e pelo processamento reais.
 *
 * O envio ao Gateway roda sem aguardar depois do commit; antes de entregar um webhook de Estorno
 * o teste espera a referência gravada, senão o webhook não acha o Estorno (D-57).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { RelayOutboxJob } from '../src/modules/notificacoes/relay-outbox.job.js';
import type { EmissorWebhookSimulado, EventoWebhookSimulado } from '../src/modules/pagamentos/emissor-webhook-simulado.js';
import { EnvioEstornosJob } from '../src/modules/pagamentos/envio-estornos.job.js';
import { EstornosService } from '../src/modules/pagamentos/estornos.service.js';
import { ExpiracaoPrazoJob } from '../src/modules/pagamentos/expiracao-prazo.job.js';
import { GATEWAY_PAGAMENTO } from '../src/modules/pagamentos/gateway-pagamento.js';
import { GatewayPagamentoSimulado, VALOR_SENTINELA_ESTORNO_FALHOU } from '../src/modules/pagamentos/gateway-simulado.js';
import { AmbientePedidos } from './apoio-pedidos.js';
import type { ClienteTeste } from './apoio-pagamentos.js';
import { ClienteSse, drenarOutbox, esperar } from './apoio-sse.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

/** Emissor do Gateway Simulado que guarda os eventos em vez de enviá-los. */
class EmissorCaptura implements EmissorWebhookSimulado {
  readonly eventos: EventoWebhookSimulado[] = [];

  emitir(evento: EventoWebhookSimulado): Promise<void> {
    this.eventos.push(evento);
    return Promise.resolve();
  }

  doEstorno(estornoId: string): EventoWebhookSimulado[] {
    return this.eventos.filter((e) => e.estornoId === estornoId);
  }
}

executar('Estorno, retentativa e aprovação tardia (PostgreSQL)', () => {
  const emissor = new EmissorCaptura();
  // Um só Gateway para o app e para a segunda instância: o sentinela de falha vive nele.
  const gateway = new GatewayPagamentoSimulado(undefined, emissor);
  const amb = new AmbientePedidos((modulo) => modulo.overrideProvider(GATEWAY_PAGAMENTO).useValue(gateway));
  const sse = new ClienteSse(() => amb.porta());
  let relay: RelayOutboxJob;

  beforeAll(async () => {
    await amb.iniciar();
    relay = amb.app.get(RelayOutboxJob);
  }, 60_000);

  afterEach(() => {
    sse.fecharTodas();
  });

  afterAll(async () => {
    sse.fecharTodas();
    await amb.encerrar();
  }, 60_000);

  function cancelar(auth: string, pedidoId: string) {
    return amb.http().post(`/v1/pedidos/${pedidoId}/cancelamento`).set('Authorization', auth).send();
  }

  /** Pedido PAGO no cartão (sem itens: o Estorno só depende do Pagamento). */
  async function pedidoPagoNoCartao(cliente: ClienteTeste, totalCentavos: number) {
    const pedido = await amb.criarPedido(cliente.id, 'CARTAO_CREDITO', { totalCentavos });
    const pagamentoId = await amb.pagarComCartao(cliente.auth, pedido.id);
    expect(await amb.statusPedido(pedido.id)).toBe('PAGO');
    return { ...pedido, pagamentoId };
  }

  /** Pedido PAGO e cancelado pelo Cliente; devolve o Estorno (único) com a referência já gravada. */
  async function canceladoComEstorno(rotulo: string, totalCentavos: number) {
    const cliente = await amb.criarCliente(rotulo);
    const pedido = await pedidoPagoNoCartao(cliente, totalCentavos);
    const resposta = await cancelar(cliente.auth, pedido.id).expect(200);
    expect(resposta.body.status).toBe('CANCELADO');
    const [estorno, ...outros] = await amb.estornosDoPedido(pedido.id);
    expect(outros).toEqual([]);
    const referencia = await amb.referenciaDoEstorno(estorno!.id);
    return { cliente, pedido, estornoId: estorno!.id, referencia };
  }

  async function statusEstorno(estornoId: string) {
    const [linha] = (await amb.banco.query(
      'SELECT status, referencia_externa, concluido_em IS NOT NULL AS concluido FROM estornos WHERE id = $1',
      [estornoId],
    )) as Array<{ status: string; referencia_externa: string | null; concluido: boolean }>;
    return linha!;
  }

  /** Espera o n-ésimo evento capturado do Estorno e o commit da referência dele; então o entrega assinado. */
  async function entregarCapturado(estornoId: string, n: number) {
    await amb.aguardar(() => emissor.doEstorno(estornoId).length >= n, `${n}º webhook do Estorno ${estornoId}`);
    const evento = emissor.doEstorno(estornoId)[n - 1]!;
    await amb.aguardar(
      async () => (await statusEstorno(estornoId)).referencia_externa === evento.referenciaExterna,
      `referência ${evento.referenciaExterna} gravada`,
    );
    const corpo = amb.evento(evento.tipo, evento.referenciaExterna, evento.valorCentavos);
    const resposta = await amb.enviarWebhook(corpo).expect(200);
    expect(resposta.body).toEqual({ recebido: true, duplicado: false });
    return { evento, corpo };
  }

  function contarOutbox(pedidoId: string, tipo: string): Promise<number> {
    return amb.contar('SELECT count(*) AS n FROM outbox_eventos WHERE agregado_id = $1 AND tipo = $2', [pedidoId, tipo]);
  }

  it('TC-PAG-06 cancelar Pedido pago no cartão cria um Estorno integral SOLICITADO, único, concluído só pelo webhook', async () => {
    const VALOR = 45000;
    const cliente = await amb.criarCliente('pag06');
    const pedido = await pedidoPagoNoCartao(cliente, VALOR);

    await cancelar(cliente.auth, pedido.id).expect(200);
    // Repetir o cancelamento não cria outro Estorno (UC-SIS-03 1a).
    await cancelar(cliente.auth, pedido.id).expect(200);
    const [estorno, ...outros] = await amb.estornosDoPedido(pedido.id);
    expect(outros).toEqual([]);
    expect(estorno).toMatchObject({
      pagamento_id: pedido.pagamentoId,
      valor_centavos: VALOR,
      status: 'SOLICITADO',
      motivo: 'Cancelamento pelo Cliente',
      solicitado_por_id: cliente.id,
      concluido: false,
    });

    // Pedir de novo pelo serviço devolve o mesmo Estorno.
    const repetido = await amb.banco.transaction((m) =>
      amb.app.get(EstornosService).solicitar(m, { pagamentoId: pedido.pagamentoId, motivo: 'Repetição', solicitadoPorId: null }),
    );
    expect(repetido).toMatchObject({ id: estorno!.id, valorCentavos: VALOR });
    // Um Estorno adicional, do mesmo valor ou de valor maior, é recusado pelo esquema (RNF-CON-09).
    const inserir = (valor: number) =>
      amb.banco.query("INSERT INTO estornos (pagamento_id, valor_centavos, motivo) VALUES ($1, $2, 'Extra e2e')", [
        pedido.pagamentoId,
        valor,
      ]);
    await expect(inserir(VALOR)).rejects.toThrow(/uq_estornos_um_por_pagamento/);
    await expect(inserir(1)).rejects.toThrow(/uq_estornos_um_por_pagamento|fk_estornos_pagamento_valor/);
    const [soma] = (await amb.banco.query(
      'SELECT count(*)::int AS n, SUM(valor_centavos)::int AS total FROM estornos WHERE pagamento_id = $1',
      [pedido.pagamentoId],
    )) as Array<{ n: number; total: number }>;
    expect(soma).toEqual({ n: 1, total: VALOR });

    // Aceito pelo Gateway, segue SOLICITADO até o webhook (D-46).
    const referencia = await amb.referenciaDoEstorno(estorno!.id);
    expect(await statusEstorno(estorno!.id)).toMatchObject({ status: 'SOLICITADO', concluido: false });
    expect(await amb.statusPagamento(pedido.pagamentoId)).toBe('APROVADO');

    const concluido = amb.evento('ESTORNO_CONCLUIDO', referencia, VALOR);
    const resposta = await amb.enviarWebhook(concluido).expect(200);
    expect(resposta.body).toEqual({ recebido: true, duplicado: false });
    expect(await statusEstorno(estorno!.id)).toEqual({ status: 'CONCLUIDO', referencia_externa: referencia, concluido: true });
    expect(await amb.statusPagamento(pedido.pagamentoId)).toBe('ESTORNADO');
    expect(await contarOutbox(pedido.id, 'ESTORNO_CONCLUIDO')).toBe(1);

    // Reentrega do mesmo eventoId.
    const reentrega = await amb.enviarWebhook(concluido).expect(200);
    expect(reentrega.body).toEqual({ recebido: true, duplicado: true });
    expect(await contarOutbox(pedido.id, 'ESTORNO_CONCLUIDO')).toBe(1);
    expect(await amb.statusPagamento(pedido.pagamentoId)).toBe('ESTORNADO');
    expect(await amb.estornosDoPedido(pedido.id)).toHaveLength(1);
  });

  it('TC-PAG-07 valor sentinela 99907: ESTORNO_FALHOU, reenvio pelo job com o mesmo Estorno e ESTORNO_CONCLUIDO; duas instâncias não enviam duas vezes', async () => {
    const segunda: INestApplication = await amb.novaInstancia();
    const jobs = [amb.app.get(EnvioEstornosJob), segunda.get(EnvioEstornosJob)];
    // Vários Estornos pendentes ao mesmo tempo deixam a disputa entre as instâncias real.
    const casos: Array<{ cliente: ClienteTeste; pedido: { id: string; pagamentoId: string }; estornoId: string }> = [];
    for (let i = 0; i < 3; i++) {
      const cliente = await amb.criarCliente(`pag07-${i}`);
      const pedido = await pedidoPagoNoCartao(cliente, VALOR_SENTINELA_ESTORNO_FALHOU);
      await cancelar(cliente.auth, pedido.id).expect(200);
      const [estorno, ...outros] = await amb.estornosDoPedido(pedido.id);
      expect(outros).toEqual([]);
      casos.push({ cliente, pedido, estornoId: estorno!.id });
    }

    // 1ª tentativa (envio logo após o cancelamento): o simulador responde ESTORNO_FALHOU.
    const primeiras = new Map<string, string>();
    for (const { estornoId } of casos) {
      const { evento } = await entregarCapturado(estornoId, 1);
      expect(evento).toMatchObject({ tipo: 'ESTORNO_FALHOU', valorCentavos: VALOR_SENTINELA_ESTORNO_FALHOU });
      primeiras.set(estornoId, evento.referenciaExterna);
      expect(await statusEstorno(estornoId)).toMatchObject({ status: 'FALHOU', concluido: false });
    }
    // A falha fica visível no detalhe do Pedido (o painel do Administrador é do M4).
    const detalhe = await amb.http().get(`/v1/pedidos/${casos[0]!.pedido.id}`).set('Authorization', casos[0]!.cliente.auth).expect(200);
    expect(detalhe.body.estornos).toEqual([expect.objectContaining({ id: casos[0]!.estornoId, status: 'FALHOU' })]);

    // Reenvio: as duas instâncias do job ao mesmo tempo.
    await Promise.all(jobs.map((job) => job.processarLote()));
    for (const { estornoId } of casos) {
      const referencia = await amb.referenciaDoEstorno(estornoId, primeiras.get(estornoId)!);
      expect(await statusEstorno(estornoId)).toMatchObject({ status: 'SOLICITADO', referencia_externa: referencia });
    }
    // Rodada extra das duas instâncias: Estorno recém-aceito aguarda o webhook e não é reenviado.
    await Promise.all(jobs.map((job) => job.processarLote()));
    await esperar(600); // o simulador emite ~200 ms após cada aceite
    for (const { estornoId } of casos) {
      const enviados = emissor.doEstorno(estornoId);
      expect({ estornoId, tipos: enviados.map((e) => e.tipo) }).toEqual({
        estornoId,
        tipos: ['ESTORNO_FALHOU', 'ESTORNO_CONCLUIDO'],
      });
      // Mesmo Estorno (mesma chave para o Gateway), referência nova.
      expect(enviados[1]!.referenciaExterna).not.toBe(enviados[0]!.referenciaExterna);
    }

    // 2ª tentativa: ESTORNO_CONCLUIDO.
    for (const { pedido, estornoId } of casos) {
      await entregarCapturado(estornoId, 2);
      expect(await statusEstorno(estornoId)).toMatchObject({ status: 'CONCLUIDO', concluido: true });
      expect(await amb.statusPagamento(pedido.pagamentoId)).toBe('ESTORNADO');
      expect(await amb.estornosDoPedido(pedido.id)).toEqual([expect.objectContaining({ id: estornoId, status: 'CONCLUIDO' })]);
      expect(await contarOutbox(pedido.id, 'ESTORNO_CONCLUIDO')).toBe(1);
    }
  }, 60_000);

  it.each(['expiração', 'cancelamento pelo Cliente'] as const)(
    'TC-SIS-06 PAGAMENTO_APROVADO de PIX em Pedido já Cancelado por %s: Pagamento APROVADO para estorno, Pedido segue Cancelado e Estorno automático',
    async (causa) => {
      const cliente = await amb.criarCliente(`sis06-${causa === 'expiração' ? 'exp' : 'can'}`);
      const pedido = await amb.criarPedido(cliente.id, 'PIX');
      const pix = await amb.criarPagamento(cliente.auth, pedido.id, { forma: 'PIX' }).expect(201);
      const pagamentoId = pix.body.id as string;
      const referencia = await amb.referenciaExterna(pagamentoId);

      if (causa === 'expiração') {
        await amb.banco.query(
          "UPDATE pedidos SET criado_em = now() - interval '4 days', prazo_pagamento_em = now() - interval '1 minute' WHERE id = $1",
          [pedido.id],
        );
        await amb.app.get(ExpiracaoPrazoJob).processarLote();
        expect(await amb.statusPagamento(pagamentoId)).toBe('EXPIRADO');
      } else {
        await cancelar(cliente.auth, pedido.id).expect(200);
        expect(await amb.statusPagamento(pagamentoId)).toBe('CANCELADO');
      }
      expect(await amb.statusPedido(pedido.id)).toBe('CANCELADO');
      const historicoAntes = await amb.banco.query(
        'SELECT status_anterior, status_novo FROM historico_pedido WHERE pedido_id = $1',
        [pedido.id],
      );
      expect(await amb.estornosDoPedido(pedido.id)).toEqual([]);

      const resposta = await amb
        .enviarWebhook(amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos))
        .expect(200);
      expect(resposta.body).toEqual({ recebido: true, duplicado: false });

      expect(
        await amb.banco.query(
          'SELECT status, duplicado_para_estorno, aprovado_em IS NOT NULL AS aprovado FROM pagamentos WHERE id = $1',
          [pagamentoId],
        ),
      ).toEqual([{ status: 'APROVADO', duplicado_para_estorno: true, aprovado: true }]);
      expect(await amb.statusPedido(pedido.id)).toBe('CANCELADO');
      expect(
        await amb.banco.query('SELECT status_anterior, status_novo FROM historico_pedido WHERE pedido_id = $1', [
          pedido.id,
        ]),
      ).toEqual(historicoAntes);
      const [estorno, ...outros] = await amb.estornosDoPedido(pedido.id);
      expect(outros).toEqual([]);
      expect(estorno).toMatchObject({
        pagamento_id: pagamentoId,
        valor_centavos: pedido.totalCentavos,
        status: 'SOLICITADO',
        solicitado_por_id: null,
      });
      // O controller envia ao Gateway depois do commit.
      await amb.referenciaDoEstorno(estorno!.id);
    },
  );

  it('TC-SIS-06 aprovação de um segundo Pagamento em Pedido já Pago: Estorno automático e um só APROVADO no índice uq_pagamentos_aprovado', async () => {
    const cliente = await amb.criarCliente('sis06-pago');
    const pedido = await amb.criarPedido(cliente.id, 'PIX');
    // PIX A expira no gateway; o Cliente paga com o PIX B, que aprova o Pedido.
    const pixA = (await amb.criarPagamento(cliente.auth, pedido.id, { forma: 'PIX' }).expect(201)).body
      .id as string;
    const referenciaA = await amb.referenciaExterna(pixA);
    await amb.enviarWebhook(amb.evento('PAGAMENTO_EXPIRADO', referenciaA, pedido.totalCentavos)).expect(200);
    expect(await amb.statusPagamento(pixA)).toBe('EXPIRADO');
    const pixB = (await amb.criarPagamento(cliente.auth, pedido.id, { forma: 'PIX' }).expect(201)).body
      .id as string;
    expect(pixB).not.toBe(pixA);
    await amb
      .enviarWebhook(amb.evento('PAGAMENTO_APROVADO', await amb.referenciaExterna(pixB), pedido.totalCentavos))
      .expect(200);
    expect(await amb.statusPedido(pedido.id)).toBe('PAGO');

    // A aprovação tardia do PIX A chega depois.
    const resposta = await amb
      .enviarWebhook(amb.evento('PAGAMENTO_APROVADO', referenciaA, pedido.totalCentavos))
      .expect(200);
    expect(resposta.body).toEqual({ recebido: true, duplicado: false });

    expect(
      await amb.banco.query(
        'SELECT id, status, duplicado_para_estorno FROM pagamentos WHERE pedido_id = $1 ORDER BY criado_em, id',
        [pedido.id],
      ),
    ).toEqual([
      { id: pixA, status: 'APROVADO', duplicado_para_estorno: true },
      { id: pixB, status: 'APROVADO', duplicado_para_estorno: false },
    ]);
    expect(await amb.statusPedido(pedido.id)).toBe('PAGO');
    expect(
      await amb.banco.query('SELECT status_anterior, status_novo FROM historico_pedido WHERE pedido_id = $1', [
        pedido.id,
      ]),
    ).toEqual([{ status_anterior: 'AGUARDANDO_PAGAMENTO', status_novo: 'PAGO' }]);
    const [estorno, ...outros] = await amb.estornosDoPedido(pedido.id);
    expect(outros).toEqual([]);
    expect(estorno).toMatchObject({
      pagamento_id: pixA,
      valor_centavos: pedido.totalCentavos,
      status: 'SOLICITADO',
      solicitado_por_id: null,
    });
    await amb.referenciaDoEstorno(estorno!.id);

    // O índice parcial continua barrando um segundo APROVADO que não seja para estorno.
    await expect(
      amb.banco.query('UPDATE pagamentos SET duplicado_para_estorno = false WHERE id = $1', [pixA]),
    ).rejects.toThrow(/uq_pagamentos_aprovado/);
  });

  it('TC-NOT-03 ESTORNO_CONCLUIDO gera, após o relay, uma só Notificação ao Cliente e a reentrega não duplica', async () => {
    await drenarOutbox(relay);
    const { cliente, pedido, referencia } = await canceladoComEstorno('not03-a', 30000);
    const outro = await amb.criarCliente('not03-b');
    const conexao = await sse.abrir(cliente.auth);
    expect(conexao.status).toBe(200);
    await drenarOutbox(relay); // eventos do cancelamento

    const notificacoes = () =>
      amb.banco.query(
        "SELECT usuario_id, lida_em FROM notificacoes WHERE pedido_id = $1 AND tipo = 'ESTORNO_CONCLUIDO'",
        [pedido.id],
      );
    const doOutro = () => amb.contar('SELECT count(*) AS n FROM notificacoes WHERE usuario_id = $1', [outro.id]);
    expect(await notificacoes()).toEqual([]);

    const concluido = amb.evento('ESTORNO_CONCLUIDO', referencia, pedido.totalCentavos);
    expect((await amb.enviarWebhook(concluido).expect(200)).body).toEqual({ recebido: true, duplicado: false });
    await drenarOutbox(relay);

    expect(await notificacoes()).toEqual([{ usuario_id: cliente.id, lida_em: null }]);
    expect(await doOutro()).toBe(0);
    const doEstorno = (eventos: Array<{ evento: string | null; dados: Record<string, unknown> }>) =>
      eventos.filter((e) => e.evento === 'ESTORNO_CONCLUIDO' && e.dados.pedidoId === pedido.id);
    await conexao.aguardar((eventos) => doEstorno(eventos).length === 1);
    const lista = await amb.http().get('/v1/notificacoes').set('Authorization', cliente.auth).expect(200);
    expect(JSON.stringify(lista.body)).toContain('ESTORNO_CONCLUIDO');

    // Reentrega do mesmo eventoId: nenhum evento nem Notificação novos.
    expect((await amb.enviarWebhook(concluido).expect(200)).body).toEqual({ recebido: true, duplicado: true });
    await drenarOutbox(relay);
    await esperar(200);
    expect(await notificacoes()).toEqual([{ usuario_id: cliente.id, lida_em: null }]);
    expect(await contarOutbox(pedido.id, 'ESTORNO_CONCLUIDO')).toBe(1);
    expect(doEstorno(conexao.eventos)).toHaveLength(1);
    expect(await doOutro()).toBe(0);
  }, 15_000);
});
