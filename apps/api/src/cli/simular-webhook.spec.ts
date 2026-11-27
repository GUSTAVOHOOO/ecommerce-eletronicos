import { describe, expect, it } from '@jest/globals';
import { validarWebhook } from '../common/webhook/hmac-webhook.js';
import { executarCliSimularWebhook } from './simular-webhook.js';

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
});
