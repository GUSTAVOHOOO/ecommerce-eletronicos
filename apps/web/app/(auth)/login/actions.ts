'use server';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { autenticarUsuario } from '@/lib/auth';
import { unirCarrinhoVisitante } from '@/lib/carrinho';
import { gravarSessao } from '@/lib/cookie';
import { resultadoDeErro, MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { destinoAutenticado, loginSchema } from '@/lib/schemas/auth';
import { destinoPosUniao } from '@/lib/uniao-carrinho';

export type EstadoLogin = { erro?: string; errors?: { email?: string[]; senha?: string[] } };

export async function entrar(entrada: unknown, retorno?: string): Promise<EstadoLogin> {
  const validacao = loginSchema.safeParse(entrada);
  if (!validacao.success) return { errors: z.flattenError(validacao.error).fieldErrors };
  let sessao;
  const cabecalhosEntrada = await headers();
  try {
    sessao = await autenticarUsuario(validacao.data, cabecalhosEntrada);
    gravarSessao(await cookies(), sessao);
  } catch (erro) {
    const resultado = resultadoDeErro(erro, { contexto: 'login' });
    return { erro: resultado.erro ?? MENSAGEM_ERRO_GERAL };
  }
  const destino = destinoAutenticado(retorno, sessao.usuario.papel);
  if (sessao.usuario.trocaSenhaObrigatoria)
    redirect(`/trocar-senha-obrigatoria?retorno=${encodeURIComponent(destino)}`);
  if (sessao.usuario.papel === 'CLIENTE') {
    const uniao = await unirCarrinhoVisitante(sessao.accessToken, cabecalhosEntrada);
    if (uniao.unido) revalidatePath('/carrinho');
    redirect(destinoPosUniao(destino, uniao));
  }
  redirect(destino);
}
