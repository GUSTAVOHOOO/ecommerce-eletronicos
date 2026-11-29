'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requisitarApi } from '@/lib/api';
import { sessaoSchema } from '@/lib/auth';
import { gravarSessao } from '@/lib/cookie';
import { resultadoDeErro, MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { cadastroSchema } from '@/lib/schemas/cadastro-recuperacao';
import { ehApiError } from '@/lib/api-error';
export async function cadastrar(entrada: unknown) {
  const v = cadastroSchema.safeParse(entrada);
  if (!v.success) return { errors: v.error.flatten().fieldErrors };
  const { confirmacao: _confirmacao, ...corpo } = v.data;
  void _confirmacao;
  try {
    const resposta = await requisitarApi({
      metodo: 'post',
      caminho: '/auth/cadastro',
      corpo,
      cache: 'no-store',
      cabecalhosEntrada: await headers(),
    });
    gravarSessao(await cookies(), sessaoSchema.parse(resposta.dados));
  } catch (erro) {
    if (
      ehApiError(erro) &&
      (erro.codigo === 'CADASTRO_NAO_CONCLUIDO' ||
        erro.codigo === 'EMAIL_JA_CADASTRADO' ||
        erro.status === 409)
    )
      return { erro: 'Não foi possível concluir o cadastro com os dados informados.' };
    const r = resultadoDeErro(erro, { contexto: 'senha' });
    return { erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
  }
  redirect('/verificar-email?pendente=1');
}
