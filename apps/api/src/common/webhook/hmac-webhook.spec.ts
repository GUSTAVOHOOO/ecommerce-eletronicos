import { createHmac } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { assinarWebhook, validarWebhook } from './hmac-webhook.js';

const SEGREDO = 'segredo-de-teste-com-no-minimo-32-bytes!!';
const AGORA_S = 1_764_300_000;
const corpo = Buffer.from('{"eventoId":"evt_1"}', 'utf8');
/** HMAC calculado à mão sobre `<timestamp>.<rawBody>` com o timestamp exatamente como enviado. */
const hmac = (timestamp: string) => createHmac('sha256', SEGREDO).update(`${timestamp}.${corpo.toString('utf8')}`).digest('hex');
const validar = (timestampHeader: string | undefined, signatureHeader = timestampHeader ? hmac(timestampHeader) : undefined) =>
  validarWebhook({ rawBody: corpo, timestampHeader, signatureHeader, secret: SEGREDO, agoraSegundos: AGORA_S });
const EXPIRADO = { ok: false, status: 400, codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' };

describe('validarWebhook: X-Webhook-Timestamp (ADR-0008, RNF-SEG-16)', () => {
  it('aceita 10 dígitos como segundos dentro da janela de 300 s', () => {
    expect(validar(String(AGORA_S))).toEqual({ ok: true });
    expect(validar(String(AGORA_S - 300))).toEqual({ ok: true });
    expect(validar(String(AGORA_S + 300))).toEqual({ ok: true });
  });

  it('aceita 13 dígitos como milissegundos dentro da janela de 300 s', () => {
    expect(validar(String(AGORA_S * 1000 + 999))).toEqual({ ok: true });
    expect(validar(String((AGORA_S - 300) * 1000))).toEqual({ ok: true });
    expect(validar(String((AGORA_S + 300) * 1000))).toEqual({ ok: true });
  });

  it('recusa com 400 fora da janela, em segundos e em milissegundos', () => {
    expect(validar(String(AGORA_S - 301))).toEqual(EXPIRADO);
    expect(validar(String(AGORA_S + 301))).toEqual(EXPIRADO);
    expect(validar(String((AGORA_S - 300) * 1000 - 1))).toEqual(EXPIRADO);
    expect(validar(String((AGORA_S + 300) * 1000 + 1))).toEqual(EXPIRADO);
  });

  it('recusa com 401 assinatura ausente ou malformada antes de qualquer checagem de timestamp (UC-SIS-01)', () => {
    const INVALIDA = { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
    for (const sig of [undefined, '', 'abc', 'g'.repeat(64), 'a'.repeat(63), 'a'.repeat(65)]) {
      for (const ts of [String(AGORA_S), String(AGORA_S - 301), undefined, 'invalido']) {
        expect(
          validarWebhook({ rawBody: corpo, timestampHeader: ts, signatureHeader: sig, secret: SEGREDO, agoraSegundos: AGORA_S }),
        ).toEqual(INVALIDA);
      }
    }
  });

  it('recusa com 401 HMAC inválido com timestamp sintaticamente válido mesmo fora da janela de 5 min (UC-SIS-01)', () => {
    const INVALIDA = { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
    expect(validar(String(AGORA_S - 301), 'a'.repeat(64))).toEqual(INVALIDA);
    expect(validar(String((AGORA_S + 301) * 1000), 'b'.repeat(64))).toEqual(INVALIDA);
  });

  it('recusa com 400 timestamp ausente ou sintaticamente inválido quando a assinatura tem formato válido', () => {
    for (const ts of [undefined, '', '176430000', '17643000000', '176430000000', '17643000000000', '1764300000.5', '-176430000', ' 1764300000', '176430000a', '1764300000000\n'])
      expect(validar(ts, 'a'.repeat(64))).toEqual(EXPIRADO);
  });

  it('assina `<timestamp>.<rawBody>` com o timestamp exatamente como veio', () => {
    const ms = String(AGORA_S * 1000);
    // A assinatura sobre o valor convertido para segundos não vale para o cabeçalho em milissegundos.
    expect(validar(ms, hmac(String(AGORA_S)))).toEqual({ ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' });
    expect(validar(String(AGORA_S), hmac(ms))).toEqual({ ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' });
    expect(assinarWebhook(corpo, SEGREDO, ms)).toEqual({ timestamp: ms, signature: hmac(ms) });
    expect(assinarWebhook(corpo, SEGREDO, AGORA_S)).toEqual({ timestamp: String(AGORA_S), signature: hmac(String(AGORA_S)) });
  });

  it('usa o relógio real quando o teste não injeta um', () => {
    const ts = String(Date.now());
    expect(validarWebhook({ rawBody: corpo, timestampHeader: ts, signatureHeader: hmac(ts), secret: SEGREDO })).toEqual({ ok: true });
  });
});
