'use server';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { sessaoSchema } from '@/lib/auth';
import { unirCarrinhoVisitante, type ResultadoUniaoCarrinho } from '@/lib/carrinho';
import { gravarSessao } from '@/lib/cookie';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { cadastroSchema, destinoAutenticado } from '@/lib/schemas/auth';

export type CampoCadastro = keyof z.input<typeof cadastroSchema>;
export type EstadoCadastro = { erro?: string; errors?: Partial<Record<CampoCadastro, string[]>> };

function destinoPosUniao(destino: string, uniao: ResultadoUniaoCarrinho): string {
  if (!uniao.unido) return destino;
  if (uniao.mudou) return '/carrinho';
  const url = new URL(destino, 'https://retorno-interno.invalid');
  const caminho = url.pathname.replace(/\/+$/, '') || '/';
  const etapa = url.searchParams.get('etapa');
  if (caminho !== '/checkout' || (etapa && etapa !== 'identificacao')) return destino;
  url.searchParams.set('etapa', 'endereco');
  return `${caminho}${url.search}${url.hash}`;
}

export async function cadastrar(entrada: unknown, retorno?: string): Promise<EstadoCadastro> {
  const validacao = cadastroSchema.safeParse(entrada);
  if (!validacao.success) return { errors: z.flattenError(validacao.error).fieldErrors };
  let sessao;
  const cabecalhosEntrada = await headers();
  try {
    const { dados } = await requisitarApi({
      metodo: 'post',
      caminho: '/auth/cadastro',
      corpo: validacao.data,
      cache: 'no-store',
      cabecalhosEntrada,
    });
    sessao = sessaoSchema.parse(dados);
    gravarSessao(await cookies(), sessao);
  } catch (erro) {
    const { erro: msg, errors } = resultadoDeErro(erro);
    if (errors) return { errors: errors as EstadoCadastro['errors'], erro: msg };
    return { erro: msg ?? MENSAGEM_ERRO_GERAL };
  }
  const destino = destinoAutenticado(retorno);
  const uniao = await unirCarrinhoVisitante(sessao.accessToken, cabecalhosEntrada);
  if (uniao.unido) revalidatePath('/carrinho');
  redirect(destinoPosUniao(destino, uniao));
}
