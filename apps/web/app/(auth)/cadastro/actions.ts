'use server';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { sessaoSchema } from '@/lib/auth';
import { unirCarrinhoVisitante } from '@/lib/carrinho';
import { gravarSessao } from '@/lib/cookie';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { cadastroSchema, destinoAutenticado } from '@/lib/schemas/auth';
import { destinoPosUniao } from '@/lib/uniao-carrinho';

export type CampoCadastro = keyof z.input<typeof cadastroSchema>;
export type EstadoCadastro = { erro?: string; errors?: Partial<Record<CampoCadastro, string[]>> };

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
