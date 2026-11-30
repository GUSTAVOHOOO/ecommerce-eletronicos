'use server';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { lerSessao } from '@/lib/cookie';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { verificarEmailSchema } from '@/lib/schemas/auth';
import { executarAcaoComSessao, registrarErroInesperado } from '@/lib/sessao-action';

export type EstadoConfirmacao = { ok: boolean; mensagem?: string; erro?: string; tokenExpirado?: boolean; errors?: { token?: string[] } };
export type EstadoReenvio = { ok: boolean; mensagem?: string; erro?: string; jaVerificado?: boolean; exigirLogin?: boolean; aguardarSegundos?: number };
export async function confirmarEmail(entrada: unknown): Promise<EstadoConfirmacao> {
  const v = verificarEmailSchema.safeParse(entrada);
  if (!v.success) return { ok: false, errors: z.flattenError(v.error).fieldErrors };
  let mensagem: string;
  try {
    const { dados } = await requisitarApi({ metodo: 'post', caminho: '/auth/verificacao-email', corpo: { token: v.data.token }, cache: 'no-store', cabecalhosEntrada: await headers() });
    mensagem = dados.mensagem || 'E-mail verificado com sucesso.';
  } catch (erro) {
    registrarErroInesperado('confirmarEmail', erro);
    const tokenExpirado = ehApiError(erro) && erro.codigo === 'TOKEN_EXPIRADO_OU_USADO';
    const { erro: msg, errors } = resultadoDeErro(erro);
    return errors ? { ok: false, errors: errors as EstadoConfirmacao['errors'], erro: msg, tokenExpirado } : { ok: false, erro: msg ?? MENSAGEM_ERRO_GERAL, tokenExpirado };
  }
  revalidatePath('/conta');
  revalidatePath('/checkout');
  return { ok: true, mensagem };
}
export async function reenviarVerificacao(): Promise<EstadoReenvio> {
  const { accessToken, refreshToken } = lerSessao(await cookies());
  if (!accessToken && !refreshToken) return { ok: false, erro: 'Entre na sua conta para solicitar um novo e-mail de verificação.', exigirLogin: true };
  const exec = await executarAcaoComSessao(
    { acao: 'reenviarVerificacao', retorno: '/verificar-email' },
    ({ tokenAcesso, cabecalhosEntrada }) => requisitarApi({ metodo: 'post', caminho: '/auth/verificacao-email/reenvio', tokenAcesso, cache: 'no-store', cabecalhosEntrada }),
  );
  if (!exec.ok) {
    const { erro: msg, acao } = resultadoDeErro(exec.erro);
    if (ehApiError(exec.erro) && exec.erro.codigo === 'EMAIL_JA_VERIFICADO') return { ok: true, jaVerificado: true, mensagem: msg ?? 'Seu e-mail já está verificado.' };
    return { ok: false, erro: msg ?? MENSAGEM_ERRO_GERAL, aguardarSegundos: acao?.tipo === 'aguardar' ? (acao.segundos ?? 60) : undefined, exigirLogin: false };
  }
  return { ok: true, mensagem: exec.dados.dados.mensagem || 'Enviamos um novo link de verificação para o seu e-mail.' };
}
