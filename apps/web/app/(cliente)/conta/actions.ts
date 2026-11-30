'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { gravarSessao } from '@/lib/cookie';
import { verificarSessao } from '@/lib/dal';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { criarAlterarSenhaSchema, perfilContaSchema } from '@/lib/schemas/conta';
import { executarAcaoComSessao } from '@/lib/sessao-action';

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
  const exec = await executarAcaoComSessao(
    { acao: 'atualizarPerfil', retorno: '/conta' },
    ({ tokenAcesso, cabecalhosEntrada }) => requisitarApi({
      metodo: 'patch', caminho: '/conta', corpo: validacao.data,
      tokenAcesso, cabecalhosEntrada, cache: 'no-store',
    }),
  );
  if (!exec.ok) {
    const resultado = resultadoDeErro(exec.erro);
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
  const usuario = await verificarSessao({ retorno: '/conta' });
  const validacao = criarAlterarSenhaSchema(usuario.papel).safeParse(entrada);
  if (!validacao.success) return { ok: false, errors: z.flattenError(validacao.error).fieldErrors };
  const exec = await executarAcaoComSessao(
    { acao: 'alterarSenha', retorno: '/conta' },
    async ({ tokenAcesso, cabecalhosEntrada, store }) => {
      const { dados } = await requisitarApi({
        metodo: 'put', caminho: '/conta/senha',
        corpo: { senhaAtual: validacao.data.senhaAtual, novaSenha: validacao.data.novaSenha },
        tokenAcesso, cabecalhosEntrada, cache: 'no-store',
      });
      const renovacao = dados as { accessToken?: unknown; refreshToken?: unknown } | undefined;
      if (typeof renovacao?.accessToken === 'string' && typeof renovacao.refreshToken === 'string')
        gravarSessao(store, { accessToken: renovacao.accessToken, refreshToken: renovacao.refreshToken });
    },
  );
  if (!exec.ok) {
    const resultado = resultadoDeErro(exec.erro, { contexto: 'novaSenha' });
    return { ok: false, erro: resultado.erro ?? (resultado.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: resultado.errors };
  }
  revalidatePath('/conta');
  return { ok: true, mensagem: 'Senha alterada com sucesso. Sua sessão atual foi mantida.' };
}
