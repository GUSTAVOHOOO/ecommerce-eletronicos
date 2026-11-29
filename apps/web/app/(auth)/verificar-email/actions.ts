'use server';
import { cookies, headers } from 'next/headers';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { resultadoDeErro } from '@/lib/erros-api';
import { tokenSchema } from '@/lib/schemas/cadastro-recuperacao';
import { ehApiError } from '@/lib/api-error';
export async function confirmarEmail(token: unknown) {
  const v = tokenSchema.safeParse(token);
  if (!v.success) return { erro: 'Este link é inválido ou expirou.' };
  try {
    await requisitarApi({
      metodo: 'post',
      caminho: '/auth/verificacao-email',
      corpo: { token: v.data },
      cache: 'no-store',
      cabecalhosEntrada: await headers(),
    });
    return { ok: true };
  } catch (e) {
    return { erro: resultadoDeErro(e).erro ?? 'Não foi possível confirmar o e-mail.' };
  }
}
export async function reenviarEmail() {
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) return { erro: 'Entre na sua conta para solicitar outro link.' };
  try {
    await requisitarApi({
      metodo: 'post',
      caminho: '/auth/verificacao-email/reenvio',
      tokenAcesso,
      cache: 'no-store',
      cabecalhosEntrada: await headers(),
    });
    return { ok: true, segundos: 60 };
  } catch (e) {
    if (ehApiError(e) && e.codigo === 'EMAIL_JA_VERIFICADO') return { verificado: true };
    if (ehApiError(e) && e.status === 429)
      return {
        erro: 'Aguarde antes de solicitar outro link.',
        segundos: Math.max(0, e.retryAfterSegundos ?? 60),
      };
    return { erro: resultadoDeErro(e).erro ?? 'Não foi possível reenviar o e-mail.' };
  }
}
