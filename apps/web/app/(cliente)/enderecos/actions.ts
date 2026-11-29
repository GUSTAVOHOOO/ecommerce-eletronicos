'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { lerCookie } from '@/lib/cookie';
import { exigirPapel } from '@/lib/dal';
import { resultadoDeErro } from '@/lib/erros-api';
import { cepSchema, consultaCepSchema, enderecoSchema } from '@/lib/schemas/conta-enderecos';

async function credenciais() {
  await exigirPapel('CLIENTE', { retorno: '/enderecos' });
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fenderecos');
  return { tokenAcesso, cabecalhosEntrada: await headers(), cache: 'no-store' as const };
}
function erroAcao(erro: unknown) {
  if (ehApiError(erro) && erro.status === 401) redirect('/sessao-expirada?retorno=%2Fenderecos');
  if (ehApiError(erro) && erro.status === 403) redirect('/acesso-negado');
  return resultadoDeErro(erro);
}
export async function consultarCep(entrada: unknown) {
  await exigirPapel('CLIENTE', { retorno: '/enderecos' });
  const v = cepSchema.safeParse(entrada);
  if (!v.success) return { erro: 'Informe um CEP com 8 dígitos.' };
  try {
    const resposta = await requisitarApi({
      metodo: 'get',
      caminho: '/cep/{cep}',
      parametrosCaminho: { cep: v.data },
      cache: 'no-store',
      cabecalhosEntrada: await headers(),
    });
    return { dados: consultaCepSchema.parse(resposta.dados) };
  } catch (erro) {
    if (ehApiError(erro) && erro.status === 404)
      return { erro: 'CEP não encontrado. Confira o CEP ou preencha o endereço manualmente.' };
    if (ehApiError(erro) && erro.status === 400)
      return { erro: 'CEP inválido. Informe um CEP com 8 dígitos.' };
    if (ehApiError(erro) && erro.status === 503)
      return { erro: 'Não foi possível consultar o CEP agora. Preencha o endereço manualmente.' };
    return { erro: 'Não foi possível consultar o CEP. Preencha o endereço manualmente.' };
  }
}
export async function salvarEndereco(entrada: unknown, id?: unknown) {
  const cred = await credenciais();
  const v = enderecoSchema.safeParse(entrada);
  if (!v.success) return { errors: v.error.flatten().fieldErrors };
  const identificador = id === undefined ? undefined : z.uuid().safeParse(id);
  if (identificador && !identificador.success) return { erro: 'Endereço inválido.' };
  try {
    if (identificador?.success)
      await requisitarApi({
        metodo: 'patch',
        caminho: '/conta/enderecos/{enderecoId}',
        parametrosCaminho: { enderecoId: identificador.data },
        corpo: v.data,
        ...cred,
      });
    else
      await requisitarApi({ metodo: 'post', caminho: '/conta/enderecos', corpo: v.data, ...cred });
  } catch (erro) {
    return erroAcao(erro);
  }
  revalidatePath('/enderecos');
  return { sucesso: true };
}
export async function removerEndereco(id: unknown) {
  const cred = await credenciais();
  const v = z.uuid().safeParse(id);
  if (!v.success) return { erro: 'Endereço inválido.' };
  try {
    await requisitarApi({
      metodo: 'delete',
      caminho: '/conta/enderecos/{enderecoId}',
      parametrosCaminho: { enderecoId: v.data },
      ...cred,
    });
  } catch (erro) {
    return erroAcao(erro);
  }
  revalidatePath('/enderecos');
  return { sucesso: true };
}
export async function definirPadrao(id: unknown) {
  const cred = await credenciais();
  const v = z.uuid().safeParse(id);
  if (!v.success) return { erro: 'Endereço inválido.' };
  try {
    await requisitarApi({
      metodo: 'patch',
      caminho: '/conta/enderecos/{enderecoId}',
      parametrosCaminho: { enderecoId: v.data },
      corpo: { padrao: true },
      ...cred,
    });
  } catch (erro) {
    return erroAcao(erro);
  }
  revalidatePath('/enderecos');
  return { sucesso: true };
}
