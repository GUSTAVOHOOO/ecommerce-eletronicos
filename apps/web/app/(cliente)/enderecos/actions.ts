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
import { cepSchema, consultaCepSaidaSchema, enderecoSchema, type ConsultaCepDados } from '@/lib/schemas/endereco';
import type { EnderecoEntrega } from './lista-enderecos';

export type ResultadoAcaoEndereco = { ok: boolean; mensagem?: string; erro?: string };
export type ResultadoCep = { ok: true; dados: ConsultaCepDados } | { ok: false; manual: boolean; erro: string };
export type ResultadoSalvarEndereco = { ok: true; mensagem: string; endereco: EnderecoEntrega } | { ok: false; erro?: string; errors?: Record<string, string[]> };
const enderecoIdSchema = z.uuid();
const enderecoSaidaSchema = z.object({ id: z.uuid(), apelido: z.string(), destinatario: z.string(), cep: z.string(), logradouro: z.string(), numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.string(), padrao: z.boolean() });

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

export async function consultarCep(cepEntrada: unknown): Promise<ResultadoCep> {
  await exigirPapel('CLIENTE', { retorno: '/enderecos' });
  const v = cepSchema.safeParse(cepEntrada);
  if (!v.success) return { ok: false, manual: false, erro: v.error.issues[0]?.message ?? 'Informe um CEP válido com 8 dígitos.' };
  try {
    const res = await requisitarApi({ metodo: 'get', caminho: '/cep/{cep}', parametrosCaminho: { cep: v.data }, cabecalhosEntrada: await headers(), cache: 'no-store' });
    return { ok: true, dados: consultaCepSaidaSchema.parse(res.dados) };
  } catch (erro) {
    if (ehApiError(erro) && erro.status === 404) return { ok: false, manual: true, erro: 'CEP não encontrado. Preencha o endereço manualmente.' };
    const r = resultadoDeErro(erro);
    const manual = !ehApiError(erro) || erro.status >= 500 || erro.status === 0;
    return { ok: false, manual, erro: manual && r.erro === MENSAGEM_ERRO_GERAL ? 'Não foi possível consultar o CEP agora. Preencha o endereço manualmente.' : (r.erro ?? MENSAGEM_ERRO_GERAL) };
  }
}

export async function salvarEndereco(entrada: unknown, enderecoId?: unknown): Promise<ResultadoSalvarEndereco> {
  await exigirPapel('CLIENTE', { retorno: '/enderecos' });
  const idRes = enderecoId != null ? enderecoIdSchema.safeParse(enderecoId) : null;
  if (idRes && !idRes.success) return { ok: false, erro: 'Endereço de entrega inválido.' };
  const v = enderecoSchema.safeParse(entrada);
  if (!v.success) return { ok: false, errors: z.flattenError(v.error).fieldErrors };
  const tokenAcesso = lerCookie(await cookies(), 'acesso');
  if (!tokenAcesso) redirect('/sessao-expirada?retorno=%2Fenderecos');
  let endereco: EnderecoEntrega;
  try {
    const comum = { corpo: v.data, tokenAcesso, cabecalhosEntrada: await headers(), cache: 'no-store' as const };
    const res = idRes?.success ? await requisitarApi({ ...comum, metodo: 'patch', caminho: '/conta/enderecos/{enderecoId}', parametrosCaminho: { enderecoId: idRes.data } }) : await requisitarApi({ ...comum, metodo: 'post', caminho: '/conta/enderecos' });
    endereco = enderecoSaidaSchema.parse(res.dados);
  } catch (erro) {
    if (ehApiError(erro) && erro.status === 401) redirect('/sessao-expirada?retorno=%2Fenderecos');
    if (ehApiError(erro) && erro.status === 403) redirect(erro.codigo === 'TROCA_SENHA_OBRIGATORIA' ? '/trocar-senha-obrigatoria' : '/acesso-negado');
    const r = resultadoDeErro(erro);
    return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
  }
  revalidatePath('/enderecos'); revalidatePath('/checkout');
  return { ok: true, mensagem: idRes?.success ? 'Endereço atualizado com sucesso.' : 'Endereço cadastrado com sucesso.', endereco };
}
