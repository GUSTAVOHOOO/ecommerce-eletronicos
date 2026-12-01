'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { lerCookie } from '@/lib/cookie';
import { verificarSessao } from '@/lib/dal';
import { resultadoDeErro, MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { destinoAutenticado, trocaSenhaSchema } from '@/lib/schemas/auth';

export type EstadoTroca = {
  erro?: string;
  errors?: { novaSenha?: string[]; confirmacao?: string[] };
};
export async function trocarSenha(entrada: unknown, retorno?: string): Promise<EstadoTroca> {
  const usuario = await verificarSessao({
    permitirTrocaSenhaObrigatoria: true,
    retorno: '/trocar-senha-obrigatoria',
  });
  if (!usuario.trocaSenhaObrigatoria) redirect(destinoAutenticado(retorno, usuario.papel));
  if (!['ADMINISTRADOR', 'OPERADOR_LOGISTICO'].includes(usuario.papel)) redirect('/acesso-negado');
  const validacao = trocaSenhaSchema.safeParse(entrada);
  if (!validacao.success) return { errors: z.flattenError(validacao.error).fieldErrors };
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada');
  try {
    await requisitarApi({
      metodo: 'put',
      caminho: '/conta/senha',
      corpo: { novaSenha: validacao.data.novaSenha },
      tokenAcesso,
      cabecalhosEntrada: await headers(),
      cache: 'no-store',
    });
  } catch (erro) {
    if (ehApiError(erro) && erro.status === 401) redirect('/sessao-expirada');
    if (ehApiError(erro) && erro.status === 403 && erro.codigo === 'ACESSO_NEGADO')
      redirect('/acesso-negado');
    const resultado = resultadoDeErro(erro, { contexto: 'novaSenha' });
    if (resultado.errors?.novaSenha) return { errors: { novaSenha: resultado.errors.novaSenha } };
    return { erro: resultado.erro ?? MENSAGEM_ERRO_GERAL };
  }
  redirect(destinoAutenticado(retorno, usuario.papel));
}
