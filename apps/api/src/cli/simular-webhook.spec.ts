import { describe, expect, it, jest } from '@jest/globals';
import { validarWebhook } from '../common/webhook/hmac-webhook.js';
import { executarCliSimularWebhook, simularWebhook, type EnviarWebhook } from './simular-webhook.js';

describe('CLI dev:simular-webhook (ADR-0003, ADR-0008, RNF-MAN-01)', () => {
  const segredoTeste = 'segredo_webhook_de_teste_com_mais_de_32_caracteres_01234';

  it('recusa execução fora de NODE_ENV development/test', () => {
    const resultado = executarCliSimularWebhook([], {
      NODE_ENV: 'production',
      WEBHOOK_HMAC_SECRET: segredoTeste,
    });

    expect(resultado.ok).toBe(false);
    expect(resultado.codigoSaida).toBe(1);
    expect(resultado.mensagem).toContain('production');
  });

  it('gera timestamp de 10 dígitos e assinatura HMAC-SHA256 válida em development', () => {
    const resultado = executarCliSimularWebhook(
      ['--tipo', 'PAGAMENTO_APROVADO', '--referencia', 'pay_sim_123', '--valor', '29900'],
      {
        NODE_ENV: 'development',
        WEBHOOK_HMAC_SECRET: segredoTeste,
      },
    );

    expect(resultado.ok).toBe(true);
    expect(resultado.codigoSaida).toBe(0);
    expect(resultado.cabecalhos?.['X-Webhook-Timestamp']).toMatch(/^[0-9]{10}$/);
    expect(resultado.cabecalhos?.['X-Webhook-Signature']).toMatch(/^[0-9a-f]{64}$/);

    const validacao = validarWebhook({
      rawBody: Buffer.from(JSON.stringify(resultado.payload), 'utf8'),
      timestampHeader: resultado.cabecalhos?.['X-Webhook-Timestamp'],
      signatureHeader: resultado.cabecalhos?.['X-Webhook-Signature'],
      secret: segredoTeste,
    });

    expect(validacao).toEqual({ ok: true });
  });

  describe('envio', () => {
    const env = { NODE_ENV: 'test', WEBHOOK_HMAC_SECRET: segredoTeste };
    const resp = (status: number, corpo: unknown) =>
      new Response(JSON.stringify(corpo), { status });

    it('usa motivoRecusa no corpo e envia exatamente os bytes assinados', async () => {
      const enviar = jest.fn<EnviarWebhook>().mockResolvedValue(resp(200, {}));
      const r = await simularWebhook(['--tipo', 'PAGAMENTO_RECUSADO', '--motivo', 'sem saldo'], env, enviar);

      expect(r.codigoSaida).toBe(0);
      const [url, init] = enviar.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('http://localhost:3001/v1/webhooks/pagamentos');
      const h = init.headers as Record<string, string>;
      expect(h['Content-Type']).toBe('application/json');
      expect(h['X-Correlation-Id']).toBeTruthy();
      const corpo = JSON.parse(init.body as string);
      expect(corpo.motivoRecusa).toBe('sem saldo');
      expect(corpo.motivo).toBeUndefined();
      expect(
        validarWebhook({
          rawBody: Buffer.from(init.body as string, 'utf8'),
          timestampHeader: h['X-Webhook-Timestamp'],
          signatureHeader: h['X-Webhook-Signature'],
          secret: segredoTeste,
        }),
      ).toEqual({ ok: true });
    });

    it('base pela flag --url e pelo PORT', async () => {
      const enviar = jest.fn<EnviarWebhook>().mockResolvedValue(resp(200, {}));
      await simularWebhook(['--url', 'http://api:9000/'], env, enviar);
      await simularWebhook([], { ...env, PORT: '4010' }, enviar);
      expect(enviar.mock.calls[0]?.[0]).toBe('http://api:9000/v1/webhooks/pagamentos');
      expect(enviar.mock.calls[1]?.[0]).toBe('http://localhost:4010/v1/webhooks/pagamentos');
    });

    it.each([400, 401])('status %i -> saída 1 com status e corpo', async (status) => {
      const enviar = jest.fn<EnviarWebhook>().mockResolvedValue(resp(status, { code: 'X' }));
      const r = await simularWebhook([], env, enviar);
      expect(r.codigoSaida).toBe(1);
      expect(r.status).toBe(status);
      expect(r.resposta).toEqual({ code: 'X' });
      expect(JSON.stringify(r)).not.toContain(segredoTeste);
    });

    it('erro de rede ou timeout -> saída 1', async () => {
      const enviar = jest.fn<EnviarWebhook>().mockRejectedValue(new Error('ECONNREFUSED'));
      const r = await simularWebhook(['--url', 'http://x:1'], env, enviar);
      expect(r.codigoSaida).toBe(1);
      expect(r.mensagem).toBe('API não respondeu em http://x:1/v1/webhooks/pagamentos');
    });

    it('--somente-assinar não chama o envio', async () => {
      const enviar = jest.fn<EnviarWebhook>();
      const r = await simularWebhook(['--somente-assinar'], env, enviar);
      expect(enviar).not.toHaveBeenCalled();
      expect(r.codigoSaida).toBe(0);
    });
  });
});
