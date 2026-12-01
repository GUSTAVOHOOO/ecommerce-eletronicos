import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { DataSource, EntityManager } from 'typeorm';
import { correlationIdStorage } from '../../common/context/correlation-id.context.js';
import { assinarWebhook } from '../../common/webhook/hmac-webhook.js';
import type { ApiEnv } from '../../config/env.js';
import { WebhookPagamentosController } from './webhook-pagamentos.controller.js';
import {
  WebhookPagamentosService,
  type WebhookPagamentoEntrada,
} from './webhook-pagamentos.service.js';

const SEGREDO = 'segredo-de-teste-com-no-minimo-32-bytes!!';
const evento = (extra: Partial<WebhookPagamentoEntrada> = {}): WebhookPagamentoEntrada => ({
  provedor: 'simulador',
  eventoId: 'evt_1',
  tipo: 'PAGAMENTO_APROVADO',
  referenciaExterna: 'pay_sim_1',
  valorCentavos: 314910,
  ocorridoEm: '2026-11-27T03:35:00Z',
  ...extra,
});

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('controller do webhook de pagamentos', () => {
  function fixture() {
    const processar = jest
      .fn<WebhookPagamentosService['processar']>()
      .mockResolvedValue({ recebido: true, duplicado: false });
    const manager = {} as EntityManager;
    const transaction = jest.fn(async (_iso: string, cb: (m: EntityManager) => Promise<unknown>) =>
      cb(manager),
    );
    const config = {
      get: (chave: string) => (chave === 'WEBHOOK_HMAC_SECRET' ? SEGREDO : 300),
    } as unknown as ConfigService<ApiEnv, true>;
    const controller = new WebhookPagamentosController(
      { transaction } as unknown as DataSource,
      { processar } as unknown as WebhookPagamentosService,
      config,
    );
    const enviar = (bruto: string, opcoes: { ts?: number; assinatura?: string } = {}) => {
      const { timestamp, signature } = assinarWebhook(bruto, SEGREDO, opcoes.ts);
      let body: unknown;
      try {
        body = JSON.parse(bruto);
      } catch {
        body = undefined;
      }
      const req = { rawBody: Buffer.from(bruto, 'utf8'), body } as unknown as Request;
      return controller.receber(req, timestamp, opcoes.assinatura ?? signature);
    };
    return { processar, transaction, manager, enviar };
  }

  it('valida HMAC sobre os bytes brutos e processa na transação (TC-SIS-04)', async () => {
    const f = fixture();
    // Espaçamento diferente de JSON.stringify: re-serializar quebraria a assinatura.
    const bruto = JSON.stringify(evento(), null, 2);
    await expect(f.enviar(bruto)).resolves.toEqual({ recebido: true, duplicado: false });
    expect(f.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
    expect(f.processar).toHaveBeenCalledWith(f.manager, evento());
  });

  it('assinatura inválida responde 401 sem tocar o banco (TC-SIS-01)', async () => {
    const f = fixture();
    await expect(
      f.enviar(JSON.stringify(evento()), { assinatura: 'a'.repeat(64) }),
    ).rejects.toMatchObject({ status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' });
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('timestamp fora da janela de 300 s responde 400 sem tocar o banco (TC-SIS-01)', async () => {
    const f = fixture();
    const antigo = Math.floor(Date.now() / 1000) - 301;
    await expect(f.enviar(JSON.stringify(evento()), { ts: antigo })).rejects.toMatchObject({
      status: 400,
      codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO',
    });
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('corpo assinado mas inválido responde 400 sem tocar o banco', async () => {
    const f = fixture();
    for (const bruto of [
      JSON.stringify({ ...evento(), motivo: 'campo fora do contrato' }),
      JSON.stringify({ ...evento(), valorCentavos: 0 }),
      JSON.stringify({ ...evento(), tipo: 'PAGAMENTO_PENDENTE' }),
      'nao-e-json',
    ]) {
      await expect(f.enviar(bruto)).rejects.toMatchObject({
        status: 400,
        codigo: 'VALIDACAO_ENTRADA',
      });
    }
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('confere a assinatura antes de interpretar o corpo', async () => {
    const f = fixture();
    await expect(
      f.enviar(JSON.stringify({ lixo: true }), { assinatura: 'b'.repeat(64) }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('sem rawBody (app criado sem captura) recusa com 401, nunca re-serializa o JSON', async () => {
    const f = fixture();
    const bruto = JSON.stringify(evento());
    const { timestamp, signature } = assinarWebhook(bruto, SEGREDO);
    const controller = new WebhookPagamentosController(
      { transaction: f.transaction } as unknown as DataSource,
      { processar: f.processar } as unknown as WebhookPagamentosService,
      { get: (c: string) => (c === 'WEBHOOK_HMAC_SECRET' ? SEGREDO : 300) } as never,
    );
    await expect(
      controller.receber({ body: JSON.parse(bruto) } as Request, timestamp, signature),
    ).rejects.toMatchObject({ status: 401 });
    expect(f.transaction).not.toHaveBeenCalled();
  });
});

type Linha = Record<string, unknown>;

describe('serviço do webhook de pagamentos', () => {
  function fixture(
    opcoes: {
      pagamento?: Linha | null;
      pedido?: Linha | null;
      duplicado?: boolean;
    } = {},
  ) {
    const pagamento =
      opcoes.pagamento === null
        ? undefined
        : { id: 'pag', status: 'PENDENTE', valor_centavos: '314910', ...opcoes.pagamento };
    const pedido =
      opcoes.pedido === null
        ? undefined
        : { id: 'ped', numero: '100001', status: 'AGUARDANDO_PAGAMENTO', ...opcoes.pedido };
    const query = jest
      .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
      .mockImplementation(async (sql) => {
        if (sql.includes('INSERT INTO webhook_eventos_processados'))
          return opcoes.duplicado ? [] : [{ id: 'evt' }];
        if (sql.includes('FROM pedidos')) return pedido ? [pedido] : [];
        if (sql.includes('FROM pagamentos')) return pagamento ? [pagamento] : [];
        return [];
      });
    const manager = { query } as unknown as EntityManager;
    const escritas = () =>
      query.mock.calls
        .map(([sql]) => sql.trim())
        .filter((sql) => /^(INSERT|UPDATE|DELETE)/i.test(sql));
    return { query, manager, escritas, service: new WebhookPagamentosService() };
  }
  const evtRegistrado = (sql: string) => sql.includes('INSERT INTO webhook_eventos_processados');

  it('evento repetido não repete nenhum efeito (TC-SIS-02, RN-PAG-06)', async () => {
    const f = fixture({ duplicado: true });
    await expect(f.service.processar(f.manager, evento())).resolves.toEqual({
      recebido: true,
      duplicado: true,
    });
    expect(f.escritas()).toHaveLength(1);
    expect(f.escritas()[0]).toContain('ON CONFLICT (provedor, evento_id) DO NOTHING');
  });

  it('trava Pedido antes do Pagamento e grava o evento com o pagamento_id', async () => {
    const f = fixture();
    await f.service.processar(f.manager, evento());
    const sqls = f.query.mock.calls.map(([sql]) => sql);
    const iPedido = sqls.findIndex((s) => s.includes('FROM pedidos') && s.includes('FOR UPDATE'));
    const iPagamento = sqls.findIndex(
      (s) => s.includes('FROM pagamentos') && s.includes('FOR UPDATE') && !s.includes('pedidos'),
    );
    expect(iPedido).toBeGreaterThanOrEqual(0);
    expect(iPedido).toBeLessThan(iPagamento);
    const insert = f.query.mock.calls.find(([sql]) => evtRegistrado(sql));
    expect(insert?.[1]).toEqual(['simulador', 'evt_1', 'PAGAMENTO_APROVADO', 'pag']);
  });

  it('aprovação de Pagamento PENDENTE paga o Pedido com Histórico e outbox (TC-SIS-04)', async () => {
    const f = fixture();
    await expect(f.service.processar(f.manager, evento())).resolves.toEqual({
      recebido: true,
      duplicado: false,
    });
    const escritas = f.escritas();
    expect(escritas).toHaveLength(5);
    expect(evtRegistrado(escritas[0] ?? '')).toBe(true);
    expect(escritas[1]).toMatch(/UPDATE pagamentos SET status = 'APROVADO', aprovado_em = now\(\)/);
    expect(escritas[2]).toMatch(/^UPDATE pedidos SET status = \$2, pago_em = COALESCE\(\$3::timestamptz, now\(\)\)/);
    const update = f.query.mock.calls.find(([sql]) => sql.startsWith('UPDATE pedidos'));
    expect(update?.[1]).toEqual(['ped', 'PAGO', null]);
    expect(escritas[3]).toContain('INSERT INTO historico_pedido');
    const historico = f.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO historico_pedido'));
    expect(historico?.[1]).toEqual(['ped', 'AGUARDANDO_PAGAMENTO', 'PAGO', null, 'SISTEMA', null]);
    expect(escritas[4]).toContain('INSERT INTO outbox_eventos');
    const outbox = f.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO outbox_eventos'));
    expect(outbox?.[1]?.[0]).toBe('PEDIDO_STATUS_ALTERADO');
    expect(outbox?.[1]?.[1]).toBe('ped');
    expect(JSON.parse(String(outbox?.[1]?.[2]))).toEqual({
      pedidoId: 'ped',
      numeroPedido: 100001,
      statusAnterior: 'AGUARDANDO_PAGAMENTO',
      statusNovo: 'PAGO',
      pagamentoId: 'pag',
    });
  });

  it('aprovação de Pagamento EXPIRADO com Pedido ainda aguardando também paga (UC-SIS-01 passo Q)', async () => {
    const f = fixture({ pagamento: { status: 'EXPIRADO' } });
    await f.service.processar(f.manager, evento());
    const update = f.query.mock.calls.find(([sql]) => sql.startsWith('UPDATE pedidos'));
    expect(update?.[1]).toEqual(['ped', 'PAGO', null]);
  });

  it.each([
    ['PAGAMENTO_RECUSADO', 'RECUSADO', 'Saldo insuficiente', 'Saldo insuficiente'],
    ['PAGAMENTO_RECUSADO', 'RECUSADO', undefined, 'Pagamento recusado pelo gateway.'],
    ['PAGAMENTO_EXPIRADO', 'EXPIRADO', null, null],
  ] as const)(
    '%s marca o Pagamento como %s, mantém o Pedido e avisa o Cliente (TC-SIS-05)',
    async (tipo, status, motivoRecusa, motivoGravado) => {
      const f = fixture();
      await f.service.processar(f.manager, evento({ tipo, motivoRecusa }));
      const escritas = f.escritas();
      expect(escritas).toHaveLength(3);
      expect(escritas.some((s) => s.includes('UPDATE pedidos'))).toBe(false);
      expect(escritas.some((s) => s.includes('historico_pedido'))).toBe(false);
      const update = f.query.mock.calls.find(([sql]) => sql.includes('UPDATE pagamentos'));
      expect(update?.[1]).toEqual(['pag', status, motivoGravado]);
      const outbox = f.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO outbox_eventos'));
      expect(outbox?.[1]?.[0]).toBe('PAGAMENTO_RECUSADO');
      expect(JSON.parse(String(outbox?.[1]?.[2]))).toMatchObject({
        pedidoId: 'ped',
        numeroPedido: 100001,
        pagamentoId: 'pag',
        statusPagamento: status,
      });
    },
  );

  it.each([
    ['APROVADO', 'PAGAMENTO_RECUSADO'],
    ['APROVADO', 'PAGAMENTO_EXPIRADO'],
    ['APROVADO', 'PAGAMENTO_APROVADO'],
    ['ESTORNADO', 'PAGAMENTO_APROVADO'],
    ['ESTORNADO', 'PAGAMENTO_RECUSADO'],
    ['RECUSADO', 'PAGAMENTO_EXPIRADO'],
  ] as const)(
    'Pagamento %s não regride com %s: só grava o evento (TC-SIS-03, RN-PAG-07)',
    async (status, tipo) => {
      const pedido = status === 'RECUSADO' ? {} : { status: 'PAGO' };
      const f = fixture({ pagamento: { status }, pedido });
      await expect(f.service.processar(f.manager, evento({ tipo }))).resolves.toEqual({
        recebido: true,
        duplicado: false,
      });
      expect(f.escritas()).toHaveLength(1);
      expect(evtRegistrado(f.escritas()[0] ?? '')).toBe(true);
    },
  );

  it('valor divergente grava o evento, não aprova e loga erro com correlationId (TC-SIS-03, D-53)', async () => {
    const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const f = fixture();
    await correlationIdStorage.run({ correlationId: 'corr-1' }, () =>
      f.service.processar(f.manager, evento({ valorCentavos: 100 })),
    );
    expect(f.escritas()).toHaveLength(1);
    expect(evtRegistrado(f.escritas()[0] ?? '')).toBe(true);
    expect(erro).toHaveBeenCalledWith(
      expect.objectContaining({
        evento: 'WEBHOOK_VALOR_DIVERGENTE',
        correlationId: 'corr-1',
        valorEvento: 100,
        valorPagamento: 314910,
      }),
    );
  });

  it.each([
    ['CANCELADO', 'EXPIRADO'],
    ['CANCELADO', 'CANCELADO'],
    ['PAGO', 'PENDENTE'],
  ])(
    'aprovação para Pedido já %s fica para a P5: grava o evento, avisa e não muda nada (RN-PAG-08)',
    async (statusPedido, statusPagamento) => {
      const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const f = fixture({ pedido: { status: statusPedido }, pagamento: { status: statusPagamento } });
      const ponto = jest.spyOn(f.service, 'tratarAprovacaoComPedidoEncerrado');
      await f.service.processar(f.manager, evento());
      expect(ponto).toHaveBeenCalled();
      expect(f.escritas()).toHaveLength(1);
      expect(aviso).toHaveBeenCalledWith(
        expect.objectContaining({ evento: 'WEBHOOK_APROVACAO_PEDIDO_ENCERRADO' }),
      );
    },
  );

  it.each(['ESTORNO_CONCLUIDO', 'ESTORNO_FALHOU'] as const)(
    '%s fica para a P5: grava o evento sem pagamento e avisa',
    async (tipo) => {
      const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const f = fixture();
      const ponto = jest.spyOn(f.service, 'tratarEventoEstorno');
      await expect(f.service.processar(f.manager, evento({ tipo }))).resolves.toEqual({
        recebido: true,
        duplicado: false,
      });
      expect(ponto).toHaveBeenCalled();
      expect(f.escritas()).toHaveLength(1);
      const insert = f.query.mock.calls.find(([sql]) => evtRegistrado(sql));
      expect(insert?.[1]).toEqual(['simulador', 'evt_1', tipo, null]);
      expect(aviso).toHaveBeenCalledWith(expect.objectContaining({ evento: 'WEBHOOK_ESTORNO_PENDENTE' }));
    },
  );

  it('referência desconhecida grava o evento sem pagamento, loga erro e responde 200', async () => {
    const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const f = fixture({ pagamento: null, pedido: null });
    await expect(f.service.processar(f.manager, evento())).resolves.toEqual({
      recebido: true,
      duplicado: false,
    });
    expect(f.escritas()).toHaveLength(1);
    const insert = f.query.mock.calls.find(([sql]) => evtRegistrado(sql));
    expect(insert?.[1]?.[3]).toBeNull();
    expect(erro).toHaveBeenCalledWith(
      expect.objectContaining({ evento: 'WEBHOOK_PAGAMENTO_NAO_ENCONTRADO' }),
    );
  });
});
