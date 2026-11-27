import { createHmac, timingSafeEqual } from 'node:crypto';

export const JANELA_TOLERANCIA_WEBHOOK_SEGUNDOS = 300;

/**
 * Gera X-Webhook-Timestamp (10 dígitos, segundos Unix) e X-Webhook-Signature
 * (HMAC-SHA256 de `<timestamp>.<rawBody>`) conforme ADR-0008 e RNF-SEG-16.
 */
export function assinarWebhook(
  rawBody: string | Buffer,
  secret: string,
  timestampSegundos: number = Math.floor(Date.now() / 1000),
): { timestamp: string; signature: string } {
  const timestamp = String(timestampSegundos);
  const payload = Buffer.concat([
    Buffer.from(`${timestamp}.`, 'utf8'),
    Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8'),
  ]);
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return { timestamp, signature };
}

/**
 * Valida a janela de tolerância de 5 minutos e a assinatura HMAC-SHA256 em tempo constante.
 */
export function validarWebhook(params: {
  rawBody: Buffer;
  timestampHeader: string | undefined;
  signatureHeader: string | undefined;
  secret: string;
  toleranciaSegundos?: number;
  agoraSegundos?: number;
}): { ok: true } | { ok: false; status: 400 | 401; codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' | 'WEBHOOK_ASSINATURA_INVALIDA' } {
  const { rawBody, timestampHeader, signatureHeader, secret } = params;
  const agora = params.agoraSegundos ?? Math.floor(Date.now() / 1000);
  const tolerancia = params.toleranciaSegundos ?? JANELA_TOLERANCIA_WEBHOOK_SEGUNDOS;

  if (!timestampHeader || !/^[0-9]{10}$/.test(timestampHeader)) {
    return { ok: false, status: 400, codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' };
  }

  const ts = Number(timestampHeader);
  if (Math.abs(agora - ts) > tolerancia) {
    return { ok: false, status: 400, codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' };
  }

  if (!signatureHeader || !/^[0-9a-fA-F]{64}$/.test(signatureHeader)) {
    return { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
  }

  const esperadaHex = assinarWebhook(rawBody, secret, ts).signature;
  const recebidaBuf = Buffer.from(signatureHeader.toLowerCase(), 'hex');
  const esperadaBuf = Buffer.from(esperadaHex, 'hex');

  if (recebidaBuf.length !== esperadaBuf.length || !timingSafeEqual(recebidaBuf, esperadaBuf)) {
    return { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
  }

  return { ok: true };
}
