// [D-16] [ADR-0007] [RNF-CON-05] [AUTH-12] Ciclo da Idempotency-Key assinada em cookie HttpOnly.
import 'server-only';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { nomesCookies, opcoesCookie, type EscritorCookies, type LeitorCookies, type OpcoesCookie } from '@/lib/cookie';
import { obterEnv } from '@/lib/env';

export const TTL_IDEMPOTENCIA_SEGUNDOS = 1800;
export type StoreCookiesIdempotencia = LeitorCookies & EscritorCookies;

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const payloadSchema = z.object({
  chave: z.string().regex(UUID_V4_RE),
  revisaoHash: z.string().min(1),
  expiraEm: z.number().int().positive(),
}).strict();
type PayloadIdempotencia = z.infer<typeof payloadSchema>;

export function nomeCookieIdempotencia(): string {
  return `${nomesCookies().acesso.startsWith('dev_') ? 'dev_' : '__Host-'}idempotencia`;
}

export function opcoesCookieIdempotencia(apagar = false): OpcoesCookie {
  return { ...opcoesCookie('acesso', apagar), maxAge: apagar ? 0 : TTL_IDEMPOTENCIA_SEGUNDOS };
}

function assinar(payloadB64: string, segredo: string): Buffer {
  return createHmac('sha256', segredo).update(payloadB64, 'utf8').digest();
}

function decodificarValido(valorBruto: string | undefined, segredo: string, agoraMs: number): PayloadIdempotencia | null {
  if (!valorBruto) return null;
  const partes = valorBruto.split('.');
  if (partes.length !== 2) return null;
  const [payloadB64, assinaturaB64] = partes;
  if (!payloadB64 || !assinaturaB64 || !BASE64URL_RE.test(payloadB64) || !BASE64URL_RE.test(assinaturaB64)) return null;
  const esperada = assinar(payloadB64, segredo);
  const recebida = Buffer.from(assinaturaB64, 'base64url');
  if (recebida.length !== esperada.length || recebida.toString('base64url') !== assinaturaB64) return null;
  if (!timingSafeEqual(recebida, esperada)) return null;
  try {
    const bruto = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as unknown;
    const parsed = payloadSchema.safeParse(bruto);
    return parsed.success && parsed.data.expiraEm > agoraMs ? parsed.data : null;
  } catch {
    return null;
  }
}

function exigirRevisaoHash(revisaoHash: string): string {
  if (typeof revisaoHash !== 'string' || revisaoHash.trim().length === 0) {
    throw new TypeError('revisaoHash obrigatório para gerar chave de idempotência.');
  }
  return revisaoHash;
}

export async function lerChaveIdempotencia(revisaoHash: string, store?: LeitorCookies): Promise<string | null> {
  const hash = exigirRevisaoHash(revisaoHash);
  const leitor = store ?? (await cookies());
  const reg = decodificarValido(leitor.get(nomeCookieIdempotencia())?.value, obterEnv().COOKIE_SECRET, Date.now());
  return reg && reg.revisaoHash === hash ? reg.chave : null;
}

export async function obterOuCriarChave(revisaoHash: string, store?: StoreCookiesIdempotencia): Promise<string> {
  const hash = exigirRevisaoHash(revisaoHash);
  const cookieStore = store ?? (await cookies());
  const segredo = obterEnv().COOKIE_SECRET;
  const agoraMs = Date.now();
  const nome = nomeCookieIdempotencia();
  const existente = decodificarValido(cookieStore.get(nome)?.value, segredo, agoraMs);
  if (existente && existente.revisaoHash === hash) return existente.chave;

  const chave = randomUUID();
  const registro: PayloadIdempotencia = { chave, revisaoHash: hash, expiraEm: agoraMs + TTL_IDEMPOTENCIA_SEGUNDOS * 1000 };
  const payloadB64 = Buffer.from(JSON.stringify(registro), 'utf8').toString('base64url');
  const valor = `${payloadB64}.${assinar(payloadB64, segredo).toString('base64url')}`;
  cookieStore.set(nome, valor, opcoesCookieIdempotencia());
  return chave;
}

export async function descartarChave(store?: EscritorCookies): Promise<void> {
  const escritor = store ?? (await cookies());
  escritor.set(nomeCookieIdempotencia(), '', opcoesCookieIdempotencia(true));
}
