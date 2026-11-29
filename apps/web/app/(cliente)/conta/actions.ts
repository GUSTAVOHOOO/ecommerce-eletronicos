'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { lerCookie } from '@/lib/cookie';
import { verificarSessao } from '@/lib/dal';
import { resultadoDeErro } from '@/lib/erros-api';
import { contaSchema, senhaSchema } from '@/lib/schemas/conta-enderecos';

async function credenciais() {
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fconta');
  return { tokenAcesso, cabecalhosEntrada: await headers(), cache: 'no-store' as const };
}
function erroAcao(erro: unknown) {
  if (ehApiError(erro) && erro.status === 401 && erro.codigo !== 'CREDENCIAIS_INVALIDAS')
    redirect('/sessao-expirada?retorno=%2Fconta');
  if (ehApiError(erro) && erro.status === 403 && erro.codigo === 'ACESSO_NEGADO')
    redirect('/acesso-negado');
  return resultadoDeErro(erro, { contexto: 'novaSenha' });
}
export async function atualizarConta(entrada: unknown) {
  await verificarSessao({ retorno: '/conta' });
  const v = contaSchema.safeParse(entrada);
  if (!v.success) return { errors: v.error.flatten().fieldErrors };
  const cred = await credenciais();
  try {
    const { telefone, ...resto } = v.data;
    await requisitarApi({
      metodo: 'patch',
      caminho: '/conta',
      corpo: { ...resto, ...(telefone ? { telefone } : {}) },
      ...cred,
    });
  } catch (erro) {
    return erroAcao(erro);
  }
  revalidatePath('/conta');
  return { sucesso: true };
}
export async function alterarSenha(entrada: unknown) {
  const usuario = await verificarSessao({ retorno: '/conta' });
  const v = senhaSchema(usuario.papel === 'CLIENTE' ? 8 : 12).safeParse(entrada);
  if (!v.success) return { errors: v.error.flatten().fieldErrors };
  const cred = await credenciais();
  try {
    await requisitarApi({
      metodo: 'put',
      caminho: '/conta/senha',
      corpo: { senhaAtual: v.data.senhaAtual, novaSenha: v.data.novaSenha },
      ...cred,
    });
  } catch (erro) {
    return erroAcao(erro);
  }
  return { sucesso: true };
}
