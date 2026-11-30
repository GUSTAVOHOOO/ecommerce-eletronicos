'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { autenticarUsuario } from '@/lib/auth';
import { gravarSessao } from '@/lib/cookie';
import { resultadoDeErro, MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { destinoAutenticado, loginSchema } from '@/lib/schemas/auth';

export type EstadoLogin = { erro?: string; errors?: { email?: string[]; senha?: string[] } };
export async function entrar(entrada: unknown, retorno?: string): Promise<EstadoLogin> {
  const validacao = loginSchema.safeParse(entrada);
  if (!validacao.success) return { errors: z.flattenError(validacao.error).fieldErrors };
  let sessao;
  try {
    sessao = await autenticarUsuario(validacao.data, await headers());
    gravarSessao(await cookies(), sessao);
  } catch (erro) {
    const resultado = resultadoDeErro(erro, { contexto: 'login' });
    return { erro: resultado.erro ?? MENSAGEM_ERRO_GERAL };
  }
  const destino = destinoAutenticado(retorno);
  if (sessao.usuario.trocaSenhaObrigatoria)
    redirect(`/trocar-senha-obrigatoria?retorno=${encodeURIComponent(destino)}`);
  redirect(destino);
}
