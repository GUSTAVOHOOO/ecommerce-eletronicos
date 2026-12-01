import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import { AmbientePagamentos, type ClienteTeste, type Forma, type PedidoTeste } from './apoio-pagamentos.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

executar('Webhook de Pagamentos (PostgreSQL)', () => {
  const amb = new AmbientePagamentos();

  beforeAll(async () => {
    await amb.iniciar();
  }, 30_000);

  afterAll(async () => {
    await amb.encerrar();
  });

  interface Cenario {
    cliente: ClienteTeste;
    pedido: PedidoTeste;
    pagamentoId: string;
    referencia: string;
  }

  /** Cliente, Pedido e Pagamento PIX/boleto PENDENTE criado pela API (referência vinda do gateway). */
  async function pagamentoPendente(rotulo: string, forma: Exclude<Forma, 'CARTAO_CREDITO'>, totalCentavos?: number) {
    const cliente = await amb.criarCliente(rotulo);
    const pedido = await amb.criarPedido(cliente.id, forma, totalCentavos ? { totalCentavos } : {});
    const resposta = await amb.criarPagamento(cliente.auth, pedido.id, { forma }).expect(201);
    expect(resposta.body.status).toBe('PENDENTE');
    const pagamentoId: string = resposta.body.id;
    const cenario: Cenario = { cliente, pedido, pagamentoId, referencia: await amb.referenciaExterna(pagamentoId) };
    return cenario;
  }

  async function efeitos(pedidoId: string) {
    const historico = await amb.contar('SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1', [pedidoId]);
    const outbox = await amb.contar('SELECT count(*) AS n FROM outbox_eventos WHERE agregado_id = $1', [pedidoId]);
    return { historico, outbox };
  }

  it('TC-SIS-01 assinatura inválida (401) e timestamp fora da janela (400) não gravam nada', async () => {
    const { pedido, pagamentoId, referencia } = await pagamentoPendente('sis01', 'PIX');
    const retrato = async () => ({
      pagamento: await amb.banco.query('SELECT status, aprovado_em, atualizado_em FROM pagamentos WHERE id = $1', [
        pagamentoId,
      ]),
      pedido: await amb.banco.query('SELECT status, pago_em, atualizado_em FROM pedidos WHERE id = $1', [pedido.id]),
      eventos: await amb.contar('SELECT count(*) AS n FROM webhook_eventos_processados WHERE pagamento_id = $1', [
        pagamentoId,
      ]),
      ...(await efeitos(pedido.id)),
    });
    const antes = await retrato();
    expect(antes.eventos).toBe(0);

    const adulterado = amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos);
    const r401 = await amb.enviarWebhook(adulterado, { adulterarAssinatura: true }).expect(401);
    expect(r401.body.codigo).toBe('WEBHOOK_ASSINATURA_INVALIDA');

    const antigo = amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos);
    const atraso = Math.max(600, amb.toleranciaWebhookSegundos + 1);
    const r400 = await amb
      .enviarWebhook(antigo, { timestampSegundos: Math.floor(Date.now() / 1000) - atraso })
      .expect(400);
    expect(r400.body.codigo).toBe('WEBHOOK_TIMESTAMP_EXPIRADO');

    expect(
      await amb.contar('SELECT count(*) AS n FROM webhook_eventos_processados WHERE evento_id = ANY($1::text[])', [
        [adulterado.eventoId, antigo.eventoId],
      ]),
    ).toBe(0);
    expect(await retrato()).toEqual(antes);
    expect(antes.pagamento).toEqual([expect.objectContaining({ status: 'PENDENTE' })]);
    expect(antes.pedido).toEqual([expect.objectContaining({ status: 'AGUARDANDO_PAGAMENTO' })]);
  });

  it('TC-SIS-02 o mesmo evento 5 vezes em paralelo e 1 em sequência responde 200 com efeito único', async () => {
    const { pedido, pagamentoId, referencia } = await pagamentoPendente('sis02', 'PIX');
    const evento = amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos, {
      eventoId: `EVT-001-${randomUUID()}`,
    });

    const paralelas = await Promise.all(Array.from({ length: 5 }, () => amb.enviarWebhook(evento)));
    const sequencial = await amb.enviarWebhook(evento);
    const respostas = [...paralelas, sequencial];
    expect(respostas.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(respostas.filter((r) => r.body.duplicado === false)).toHaveLength(1);
    expect(respostas.filter((r) => r.body.duplicado === true)).toHaveLength(5);
    expect(sequencial.body).toEqual({ recebido: true, duplicado: true });

    expect(
      await amb.banco.query(
        'SELECT tipo, pagamento_id FROM webhook_eventos_processados WHERE provedor = $1 AND evento_id = $2',
        [evento.provedor, evento.eventoId],
      ),
    ).toEqual([{ tipo: 'PAGAMENTO_APROVADO', pagamento_id: pagamentoId }]);
    expect(await amb.statusPagamento(pagamentoId)).toBe('APROVADO');
    expect(await amb.statusPedido(pedido.id)).toBe('PAGO');
    expect(
      await amb.banco.query('SELECT status_anterior, status_novo, autor_papel FROM historico_pedido WHERE pedido_id = $1', [
        pedido.id,
      ]),
    ).toEqual([{ status_anterior: 'AGUARDANDO_PAGAMENTO', status_novo: 'PAGO', autor_papel: 'SISTEMA' }]);
    expect(
      await amb.banco.query('SELECT tipo FROM outbox_eventos WHERE agregado_id = $1', [pedido.id]),
    ).toEqual([{ tipo: 'PEDIDO_STATUS_ALTERADO' }]);
  });

  it('TC-SIS-03 evento fora de ordem não regride Pagamento aprovado; valor divergente grava o evento e não aprova', async () => {
    // PG1: cartão aprovado na criação (Pedido PAGO).
    const cliente = await amb.criarCliente('sis03');
    const pedido1 = await amb.criarPedido(cliente.id, 'CARTAO_CREDITO');
    const pg1 = await amb
      .criarPagamento(cliente.auth, pedido1.id, {
        forma: 'CARTAO_CREDITO',
        parcelas: 1,
        cartao: { numero: '4242424242424242', nomeTitular: 'Cliente Pagamentos', validadeMes: 12, validadeAno: 2030, cvv: '8427' },
      })
      .expect(201);
    expect(pg1.body.status).toBe('APROVADO');
    const referencia1 = await amb.referenciaExterna(pg1.body.id);
    const efeitos1 = await efeitos(pedido1.id);

    const foraDeOrdem = [
      amb.evento('PAGAMENTO_RECUSADO', referencia1, pedido1.totalCentavos, { motivoRecusa: 'Saldo insuficiente' }),
      amb.evento('PAGAMENTO_EXPIRADO', referencia1, pedido1.totalCentavos),
      amb.evento('PAGAMENTO_APROVADO', referencia1, pedido1.totalCentavos),
    ];
    for (const evento of foraDeOrdem) {
      const resposta = await amb.enviarWebhook(evento).expect(200);
      expect(resposta.body).toEqual({ recebido: true, duplicado: false });
    }
    expect(await amb.statusPagamento(pg1.body.id)).toBe('APROVADO');
    expect(await amb.statusPedido(pedido1.id)).toBe('PAGO');
    expect(await efeitos(pedido1.id)).toEqual(efeitos1);
    expect(
      await amb.contar('SELECT count(*) AS n FROM webhook_eventos_processados WHERE pagamento_id = $1', [pg1.body.id]),
    ).toBe(3);

    // PG2: PIX pendente de R$ 200,00 recebe aprovação de R$ 100,00.
    const { pedido: pedido2, pagamentoId: pg2, referencia: referencia2 } = await pagamentoPendente('sis03-pg2', 'PIX', 20000);
    const divergente = amb.evento('PAGAMENTO_APROVADO', referencia2, 10000);
    const resposta = await amb.enviarWebhook(divergente).expect(200);
    expect(resposta.body).toEqual({ recebido: true, duplicado: false });
    expect(
      await amb.banco.query('SELECT tipo, pagamento_id FROM webhook_eventos_processados WHERE evento_id = $1', [
        divergente.eventoId,
      ]),
    ).toEqual([{ tipo: 'PAGAMENTO_APROVADO', pagamento_id: pg2 }]);
    expect(await amb.statusPagamento(pg2)).toBe('PENDENTE');
    expect(await amb.statusPedido(pedido2.id)).toBe('AGUARDANDO_PAGAMENTO');
    expect(await efeitos(pedido2.id)).toEqual({ historico: 0, outbox: 0 });
  });

  it.each(['PIX', 'BOLETO'] as const)(
    'TC-SIS-04 aprovação de %s pendente muda o Pedido para PAGO com Histórico SISTEMA e outbox',
    async (forma) => {
      const { pedido, pagamentoId, referencia } = await pagamentoPendente(`sis04-${forma}`, forma);
      const resposta = await amb
        .enviarWebhook(amb.evento('PAGAMENTO_APROVADO', referencia, pedido.totalCentavos))
        .expect(200);
      expect(resposta.body).toEqual({ recebido: true, duplicado: false });

      const [pagamento] = (await amb.banco.query('SELECT status, aprovado_em FROM pagamentos WHERE id = $1', [
        pagamentoId,
      ])) as Array<{ status: string; aprovado_em: Date | null }>;
      expect(pagamento!.status).toBe('APROVADO');
      expect(pagamento!.aprovado_em).not.toBeNull();
      expect(
        await amb.banco.query('SELECT status, pago_em IS NOT NULL AS pago FROM pedidos WHERE id = $1', [pedido.id]),
      ).toEqual([{ status: 'PAGO', pago: true }]);
      expect(
        await amb.banco.query(
          'SELECT status_anterior, status_novo, autor_id, autor_papel FROM historico_pedido WHERE pedido_id = $1',
          [pedido.id],
        ),
      ).toEqual([{ status_anterior: 'AGUARDANDO_PAGAMENTO', status_novo: 'PAGO', autor_id: null, autor_papel: 'SISTEMA' }]);
      expect(
        await amb.banco.query('SELECT tipo, agregado_tipo, payload FROM outbox_eventos WHERE agregado_id = $1', [
          pedido.id,
        ]),
      ).toEqual([
        {
          tipo: 'PEDIDO_STATUS_ALTERADO',
          agregado_tipo: 'PEDIDO',
          payload: expect.objectContaining({
            pedidoId: pedido.id,
            pagamentoId,
            statusAnterior: 'AGUARDANDO_PAGAMENTO',
            statusNovo: 'PAGO',
          }),
        },
      ]);
    },
  );

  it.each([
    ['PIX', 'PAGAMENTO_RECUSADO', 'RECUSADO'],
    ['BOLETO', 'PAGAMENTO_EXPIRADO', 'EXPIRADO'],
  ] as const)(
    'TC-SIS-05 %s com %s no prazo deixa o Pedido aguardando pagamento e notifica o Cliente',
    async (forma, tipo, statusEsperado) => {
      const { cliente, pedido, pagamentoId, referencia } = await pagamentoPendente(`sis05-${forma}`, forma);
      const [prazoAntes] = (await amb.banco.query('SELECT prazo_pagamento_em FROM pedidos WHERE id = $1', [
        pedido.id,
      ])) as Array<{ prazo_pagamento_em: Date }>;
      const motivo = tipo === 'PAGAMENTO_RECUSADO' ? { motivoRecusa: 'Saldo insuficiente' } : {};
      const resposta = await amb
        .enviarWebhook(amb.evento(tipo, referencia, pedido.totalCentavos, motivo))
        .expect(200);
      expect(resposta.body).toEqual({ recebido: true, duplicado: false });

      expect(await amb.statusPagamento(pagamentoId)).toBe(statusEsperado);
      expect(
        await amb.banco.query('SELECT status, prazo_pagamento_em FROM pedidos WHERE id = $1', [pedido.id]),
      ).toEqual([{ status: 'AGUARDANDO_PAGAMENTO', prazo_pagamento_em: prazoAntes!.prazo_pagamento_em }]);
      expect(await amb.contar('SELECT count(*) AS n FROM historico_pedido WHERE pedido_id = $1', [pedido.id])).toBe(0);
      expect(
        await amb.banco.query('SELECT tipo, payload FROM outbox_eventos WHERE agregado_id = $1', [pedido.id]),
      ).toEqual([
        {
          tipo: 'PAGAMENTO_RECUSADO',
          payload: expect.objectContaining({ pedidoId: pedido.id, pagamentoId, statusPagamento: statusEsperado }),
        },
      ]);

      // Nova tentativa dentro do prazo (RN-PAG-04): outro Pagamento da mesma forma.
      const novo = await amb.criarPagamento(cliente.auth, pedido.id, { forma }).expect(201);
      expect(novo.body).toMatchObject({ forma, status: 'PENDENTE' });
      expect(novo.body.id).not.toBe(pagamentoId);
    },
  );
});
