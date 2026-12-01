'use server';
// [UC-ADM-02] [RN-CAT-04..09] [API-06] Server Actions de criação e ativação/desativação de Produto.
import { revalidatePath, updateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { criarProdutoAdminSchema } from '@/lib/schemas/admin-catalogo';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoCriarProdutoAdmin = { ok: true } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
export type ResultadoAlternarStatusProduto = { ok: true; ativo: boolean } | { ok: false; erro: string; codigo?: string };
const idSchema = z.uuid(), criadoSchema = z.object({ id: z.uuid() }), statusSchema = z.object({ id: z.uuid(), slug: z.string().optional(), ativo: z.boolean() });

function mapearErroProduto(erro: unknown) {
  if (ehApiError(erro) && erro.codigo === 'HIERARQUIA_CATEGORIA_INVALIDA') return { ok: false as const, errors: { categoriaId: ['Selecione uma subcategoria de nível 2 válida.'] } };
  const r = resultadoDeErro(erro);
  if (r.errors) return { ok: false as const, errors: r.errors };
  if (ehApiError(erro) && (erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
    const errors = erro.erros.reduce<Record<string, string[]>>((a, i) => (i.campo && i.mensagem ? ((a[i.campo] ??= []).push(i.mensagem), a) : a), {});
    if (Object.keys(errors).length > 0) return { ok: false as const, errors };
  }
  return { ok: false as const, erro: r.erro ?? MENSAGEM_ERRO_GERAL };
}

export async function criarProdutoAdmin(entrada: unknown): Promise<ResultadoCriarProdutoAdmin> {
  const valido = criarProdutoAdminSchema.safeParse(entrada);
  if (!valido.success) return { ok: false, errors: z.flattenError(valido.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'criarProdutoAdmin', retorno: '/admin/produtos/novo' }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    criadoSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/produtos', corpo: valido.data, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) return mapearErroProduto(exec.erro);
  updateTag('catalogo'); revalidatePath('/admin/produtos'); redirect(`/admin/produtos/${exec.dados.id}`);
}

export async function alternarStatusProdutoAdmin(produtoId: unknown, ativar: boolean, slug?: string): Promise<ResultadoAlternarStatusProduto> {
  const idValido = idSchema.safeParse(produtoId);
  if (!idValido.success) return { ok: false, erro: 'Produto inválido.' };
  const id = idValido.data, exec = await executarAcaoComSessao({ acao: ativar ? 'adminAtivarProduto' : 'adminDesativarProduto', retorno: '/admin/produtos' }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    statusSchema.parse((await requisitarApi({ metodo: 'post', caminho: ativar ? '/admin/produtos/{produtoId}/ativacao' : '/admin/produtos/{produtoId}/desativacao', parametrosCaminho: { produtoId: id }, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) { if (ehApiError(exec.erro) && exec.erro.status === 404) revalidatePath('/admin/produtos'); return { ok: false, codigo: ehApiError(exec.erro) ? exec.erro.codigo : undefined, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL }; }
  updateTag('catalogo'); if (!ativar && (exec.dados.slug ?? slug)) updateTag(`produto:${exec.dados.slug ?? slug}`);
  revalidatePath('/admin/produtos'); revalidatePath(`/admin/produtos/${id}`);
  return { ok: true, ativo: exec.dados.ativo };
}