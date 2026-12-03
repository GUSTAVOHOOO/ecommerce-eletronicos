import { createHmac, timingSafeEqual } from 'node:crypto';

export const JANELA_TOLERANCIA_WEBHOOK_SEGUNDOS = 300;

/** Só 10 dígitos (segundos Unix) ou 13 (milissegundos), dentro do pattern ^[0-9]{10,13}$ do contrato. */
const TIMESTAMP = /^(?:[0-9]{10}|[0-9]{13})$/;

/**
 * Gera X-Webhook-Timestamp (por padrão 10 dígitos, segundos Unix) e X-Webhook-Signature
 * (HMAC-SHA256 de `<timestamp>.<rawBody>`) conforme ADR-0008 e RNF-SEG-16.
 * Um timestamp em texto entra na assinatura exatamente como veio.
 */
export function assinarWebhook(
  rawBody: string | Buffer,
  secret: string,
  timestampSegundos: number | string = Math.floor(Date.now() / 1000),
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
 * Valida a presença/formato da assinatura, a assinatura HMAC-SHA256 em tempo constante
 * (quando o timestamp é sintaticamente válido) e a janela de tolerância de 5 minutos (UC-SIS-01 passo 2).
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
  const agoraMs = params.agoraSegundos === undefined ? Date.now() : params.agoraSegundos * 1000;
  const tolerancia = params.toleranciaSegundos ?? JANELA_TOLERANCIA_WEBHOOK_SEGUNDOS;

  if (!signatureHeader || !/^[0-9a-fA-F]{64}$/.test(signatureHeader)) {
    return { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
  }

  if (!timestampHeader || !TIMESTAMP.test(timestampHeader)) {
    return { ok: false, status: 400, codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' };
  }

  const esperadaHex = assinarWebhook(rawBody, secret, timestampHeader).signature;
  const recebidaBuf = Buffer.from(signatureHeader.toLowerCase(), 'hex');
  const esperadaBuf = Buffer.from(esperadaHex, 'hex');

  if (recebidaBuf.length !== esperadaBuf.length || !timingSafeEqual(recebidaBuf, esperadaBuf)) {
    return { ok: false, status: 401, codigo: 'WEBHOOK_ASSINATURA_INVALIDA' };
  }

  // 13 dígitos são milissegundos; 10, segundos. A janela vale igual nos dois.
  const tsMs = Number(timestampHeader) * (timestampHeader.length === 13 ? 1 : 1000);
  if (Math.abs(agoraMs - tsMs) > tolerancia * 1000) {
    return { ok: false, status: 400, codigo: 'WEBHOOK_TIMESTAMP_EXPIRADO' };
  }

  return { ok: true };
}
