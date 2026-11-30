'use server';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { gravarSessao, lerCookie } from '@/lib/cookie';
import { verificarSessao } from '@/lib/dal';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { alterarSenhaSchema, perfilContaSchema } from '@/lib/schemas/conta';

export type EstadoPerfil = {
  ok?: boolean;
  mensagem?: string;
  erro?: string;
  errors?: { nome?: string[]; telefone?: string[] };
};
export async function atualizarPerfil(entrada: unknown): Promise<EstadoPerfil> {
  await verificarSessao({ retorno: '/conta' });
  const validacao = perfilContaSchema.safeParse(entrada);
  if (!validacao.success) return { ok: false, errors: z.flattenError(validacao.error).fieldErrors };
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fconta');
  try {
    await requisitarApi({
      metodo: 'patch', caminho: '/conta', corpo: validacao.data,
      tokenAcesso, cabecalhosEntrada: await headers(), cache: 'no-store',
    });
  } catch (erro) {
    if (ehApiError(erro) && erro.status === 401) redirect('/sessao-expirada?retorno=%2Fconta');
    if (ehApiError(erro) && erro.status === 403)
      redirect(erro.codigo === 'TROCA_SENHA_OBRIGATORIA' ? '/trocar-senha-obrigatoria' : '/acesso-negado');
    const resultado = resultadoDeErro(erro);
    return { ok: false, erro: resultado.erro ?? (resultado.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: resultado.errors };
  }
  revalidatePath('/conta');
  return { ok: true, mensagem: 'Dados da conta atualizados com sucesso.' };
}

export type EstadoSenha = {
  ok?: boolean; mensagem?: string; erro?: string;
  errors?: { senhaAtual?: string[]; novaSenha?: string[]; confirmacao?: string[] };
};
export async function alterarSenha(entrada: unknown): Promise<EstadoSenha> {
  await verificarSessao({ retorno: '/conta' });
  const validacao = alterarSenhaSchema.safeParse(entrada);
  if (!validacao.success) return { ok: false, errors: z.flattenError(validacao.error).fieldErrors };
  const store = await cookies();
  const tokenAcesso = lerCookie(store, 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fconta');
  try {
    const { dados } = await requisitarApi({
      metodo: 'put', caminho: '/conta/senha',
      corpo: { senhaAtual: validacao.data.senhaAtual, novaSenha: validacao.data.novaSenha },
      tokenAcesso, cabecalhosEntrada: await headers(), cache: 'no-store',
    });
    const renovacao = dados as { accessToken?: unknown; refreshToken?: unknown } | undefined;
    if (typeof renovacao?.accessToken === 'string' && typeof renovacao.refreshToken === 'string')
      gravarSessao(store, { accessToken: renovacao.accessToken, refreshToken: renovacao.refreshToken });
  } catch (erro) {
    if (ehApiError(erro) && erro.status === 401 && erro.codigo !== 'CREDENCIAIS_INVALIDAS')
      redirect('/sessao-expirada?retorno=%2Fconta');
    if (ehApiError(erro) && erro.status === 403)
      redirect(erro.codigo === 'TROCA_SENHA_OBRIGATORIA' ? '/trocar-senha-obrigatoria' : '/acesso-negado');
    const resultado = resultadoDeErro(erro, { contexto: 'novaSenha' });
    return { ok: false, erro: resultado.erro ?? (resultado.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: resultado.errors };
  }
  return { ok: true, mensagem: 'Senha alterada com sucesso. Sua sessão atual foi mantida.' };
}
