import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { validarWebhook } from '../../common/webhook/hmac-webhook.js';
import { EmissorWebhookHttp } from './emissor-webhook-simulado.js';
import type { EnviarWebhook } from './emissor-webhook-simulado.js';

const SEGREDO = 'segredo_webhook_de_teste_com_mais_de_32_caracteres_01234';
const evento = { estornoId: 'est-1', tipo: 'ESTORNO_CONCLUIDO' as const, referenciaExterna: 'est_sim_abc', valorCentavos: 1234 };

let aviso: jest.SpiedFunction<Logger['warn']>;
beforeEach(() => {
  aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

function emissor(resposta: () => Promise<Response>, url?: string) {
  const enviar = jest.fn<EnviarWebhook>(resposta);
  return { enviar, emissor: new EmissorWebhookHttp({ url, porta: 3999, segredo: SEGREDO }, enviar) };
}

describe('EmissorWebhookHttp (Gateway Simulado)', () => {
  it('assina o corpo exato e faz POST para a URL padrão da própria API', async () => {
    const f = emissor(async () => new Response('{}', { status: 200 }));
    await f.emissor.emitir(evento);
    const [url, init] = f.enviar.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:3999/v1/webhooks/pagamentos');
    expect(init.method).toBe('POST');
    const cabecalhos = init.headers as Record<string, string>;
    const corpo = init.body as string;
    expect(
      validarWebhook({
        rawBody: Buffer.from(corpo),
        timestampHeader: cabecalhos['X-Webhook-Timestamp'],
        signatureHeader: cabecalhos['X-Webhook-Signature'],
        secret: SEGREDO,
      }),
    ).toEqual({ ok: true });
    const payload = JSON.parse(corpo) as Record<string, unknown>;
    // additionalProperties: false no contrato (WebhookPagamentoEntrada): nada de estornoId no corpo.
    expect(Object.keys(payload).sort()).toEqual(['eventoId', 'ocorridoEm', 'provedor', 'referenciaExterna', 'tipo', 'valorCentavos']);
    expect(payload).toMatchObject({ provedor: 'simulador', tipo: 'ESTORNO_CONCLUIDO', referenciaExterna: 'est_sim_abc', valorCentavos: 1234 });
  });

  it('usa GATEWAY_SIMULADO_WEBHOOK_URL quando informada e gera eventoId único', async () => {
    const f = emissor(async () => new Response('{}', { status: 200 }), 'http://api.local/v1/webhooks/pagamentos');
    await f.emissor.emitir(evento);
    await f.emissor.emitir(evento);
    const ids = f.enviar.mock.calls.map(([, init]) => (JSON.parse(init.body as string) as { eventoId: string }).eventoId);
    expect(f.enviar.mock.calls[0]?.[0]).toBe('http://api.local/v1/webhooks/pagamentos');
    expect(new Set(ids).size).toBe(2);
  });

  it('resposta não 2xx e falha de rede só geram log, sem rejeitar', async () => {
    const recusa = emissor(async () => new Response('{}', { status: 500 }));
    await expect(recusa.emissor.emitir(evento)).resolves.toBeUndefined();
    const rede = emissor(async () => Promise.reject(new Error('ECONNREFUSED')));
    await expect(rede.emissor.emitir(evento)).resolves.toBeUndefined();
    expect(aviso).toHaveBeenCalledWith(expect.objectContaining({ estornoId: 'est-1', codigo: '500' }));
    expect(aviso).toHaveBeenCalledWith(expect.objectContaining({ estornoId: 'est-1', codigo: 'ECONNREFUSED' }));
  });
});
