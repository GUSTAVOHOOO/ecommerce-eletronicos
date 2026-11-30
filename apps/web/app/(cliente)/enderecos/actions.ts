'use server';
import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { lerCookie } from '@/lib/cookie';
import { exigirPapel } from '@/lib/dal';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';

export type ResultadoAcaoEndereco = { ok: boolean; mensagem?: string; erro?: string };
const enderecoIdSchema = z.uuid();

async function executarAcao(enderecoId: unknown, operacao: 'padrao' | 'excluir'): Promise<ResultadoAcaoEndereco> {
  await exigirPapel('CLIENTE', { retorno: '/enderecos' });
  const validacao = enderecoIdSchema.safeParse(enderecoId);
  if (!validacao.success) return { ok: false, erro: 'Endereço de entrega inválido.' };
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fenderecos');
  try {
    const base = { caminho: '/conta/enderecos/{enderecoId}' as const, parametrosCaminho: { enderecoId: validacao.data }, tokenAcesso, cabecalhosEntrada: await headers(), cache: 'no-store' as const };
    await (operacao === 'padrao' ? requisitarApi({ ...base, metodo: 'patch', corpo: { padrao: true } }) : requisitarApi({ ...base, metodo: 'delete' }));
  } catch (erro) {
    if (ehApiError(erro) && erro.status === 401) redirect('/sessao-expirada?retorno=%2Fenderecos');
    if (ehApiError(erro) && erro.status === 403)
      redirect(erro.codigo === 'TROCA_SENHA_OBRIGATORIA' ? '/trocar-senha-obrigatoria' : '/acesso-negado');
    const resultado = resultadoDeErro(erro);
    return { ok: false, erro: resultado.erro ?? Object.values(resultado.errors ?? {}).flat()[0] ?? MENSAGEM_ERRO_GERAL };
  }
  revalidatePath('/enderecos');
  revalidatePath('/checkout');
  return { ok: true, mensagem: operacao === 'padrao' ? 'Endereço padrão atualizado.' : 'Endereço excluído com sucesso.' };
}

export async function definirEnderecoPadrao(enderecoId: unknown) { return executarAcao(enderecoId, 'padrao'); }
export async function excluirEndereco(enderecoId: unknown) { return executarAcao(enderecoId, 'excluir'); }
