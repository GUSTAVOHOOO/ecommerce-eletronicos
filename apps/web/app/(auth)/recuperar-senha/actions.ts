'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { apagarSessao } from '@/lib/cookie';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { redefinirSenhaSchema, solicitarRecuperacaoSchema } from '@/lib/schemas/auth';

const MENSAGEM_NEUTRA = 'Se houver uma conta ativa para este e-mail, enviaremos as instruções de recuperação.';
export type EstadoSolicitacao = { ok?: true; mensagem?: string; erro?: string; errors?: { email?: string[] } };
export type EstadoRedefinicao = { erro?: string; tokenInvalido?: boolean; errors?: { token?: string[]; novaSenha?: string[]; confirmacao?: string[] } };

export async function solicitarRecuperacao(entrada: unknown): Promise<EstadoSolicitacao> {
  const v = solicitarRecuperacaoSchema.safeParse(entrada);
  if (!v.success) return { errors: z.flattenError(v.error).fieldErrors };
  try {
    await requisitarApi({ metodo: 'post', caminho: '/auth/recuperacao-senha', corpo: v.data, cache: 'no-store', cabecalhosEntrada: await headers() });
    return { ok: true, mensagem: MENSAGEM_NEUTRA };
  } catch (erro) {
    const { erro: msg, errors } = resultadoDeErro(erro);
    return errors ? { errors: errors as EstadoSolicitacao['errors'], erro: msg } : { erro: msg ?? MENSAGEM_ERRO_GERAL };
  }
}
export async function redefinirSenha(entrada: unknown): Promise<EstadoRedefinicao> {
  const v = redefinirSenhaSchema.safeParse(entrada);
  if (!v.success) {
    const errors = z.flattenError(v.error).fieldErrors;
    return { errors, tokenInvalido: Boolean(errors.token?.length) };
  }
  try {
    await requisitarApi({ metodo: 'post', caminho: '/auth/recuperacao-senha/confirmacao', corpo: { token: v.data.token, novaSenha: v.data.novaSenha }, cache: 'no-store', cabecalhosEntrada: await headers() });
    apagarSessao(await cookies());
  } catch (erro) {
    const tokenInvalido = ehApiError(erro) && erro.codigo === 'TOKEN_EXPIRADO_OU_USADO';
    const { erro: msg, errors } = resultadoDeErro(erro, { contexto: 'novaSenha' });
    return errors ? { errors: errors as EstadoRedefinicao['errors'], erro: msg, tokenInvalido } : { erro: msg ?? MENSAGEM_ERRO_GERAL, tokenInvalido };
  }
  redirect('/login?redefinida=1');
}
