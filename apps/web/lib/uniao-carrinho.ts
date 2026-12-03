// [UC-CAR-01] [RN-CAR-05] [D-42] [AUTH-12] Flash HttpOnly dos avisos e destino pós-união.
import 'server-only';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { nomesCookies, opcoesCookie, type EscritorCookies, type LeitorCookies } from '@/lib/cookie';
import { avisoCarrinhoSaidaSchema, type AvisoCarrinhoSaida } from '@/lib/schemas/carrinho';

const MAX_COOKIE_AVISOS = 3000;
const avisosFlashSchema = z.array(avisoCarrinhoSaidaSchema.extend({ mensagem: z.string().min(1).max(240) })).max(20);
export const nomeCookieAvisosUniao = () => `${nomesCookies().acesso.startsWith('dev_') ? 'dev_' : '__Host-'}avisos_uniao`;
const opcoesCookieAvisos = (apagar = false) => ({ ...opcoesCookie('acesso', apagar), maxAge: apagar ? 0 : 60 });
export function gravarAvisosUniao(avisos: readonly AvisoCarrinhoSaida[], store: EscritorCookies): void {
  const v = avisosFlashSchema.safeParse(avisos);
  if (!v.success || v.data.length === 0) return;
  for (let n = v.data.length; n > 0; n -= 1) {
    const cod = Buffer.from(JSON.stringify(v.data.slice(0, n)), 'utf8').toString('base64url');
    if (cod.length <= MAX_COOKIE_AVISOS) { store.set(nomeCookieAvisosUniao(), cod, opcoesCookieAvisos()); return; }
  }
}
export async function lerAvisosUniaoCarrinho(store?: LeitorCookies): Promise<AvisoCarrinhoSaida[]> {
  try {
    const bruto = (store ?? (await cookies())).get(nomeCookieAvisosUniao())?.value;
    if (!bruto || bruto.length > MAX_COOKIE_AVISOS) return [];
    const p = avisosFlashSchema.safeParse(JSON.parse(Buffer.from(bruto, 'base64url').toString('utf8')));
    return p.success ? p.data : [];
  } catch { return []; }
}
export async function apagarAvisosUniaoCarrinho(store?: EscritorCookies): Promise<void> { (store ?? (await cookies())).set(nomeCookieAvisosUniao(), '', opcoesCookieAvisos(true)); }
export function destinoPosUniao(destino: string, uniao: { unido: boolean; mudou: boolean }): string {
  if (!uniao.unido) return destino;
  if (uniao.mudou) return '/carrinho';
  const url = new URL(destino, 'https://retorno-interno.invalid'), caminho = url.pathname.replace(/\/+$/, '') || '/', etapa = url.searchParams.get('etapa');
  if (caminho !== '/checkout' || (etapa && etapa !== 'identificacao')) return destino;
  url.searchParams.set('etapa', 'endereco');
  return `${caminho}${url.search}${url.hash}`;
}
