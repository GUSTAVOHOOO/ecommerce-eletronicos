'use server';
// [UC-ADM-02] [RN-CAT-05..09] [API-06] Server Actions de edição e galeria de imagens do Produto.
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { listaImagensProdutoSaidaSchema, produtoAdminSaidaSchema } from '@/lib/admin-catalogo';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { atualizarProdutoAdminSchema, reordenarImagensProdutoSchema } from '@/lib/schemas/admin-catalogo';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoAtualizarProdutoAdmin = { ok: true; mensagem: string } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
export type ResultadoImagemProdutoAdmin = { ok: true } | { ok: false; erro: string; codigo?: string };
const idSchema = z.uuid();

function revalidarProduto(id: string, ...slugs: Array<string | undefined>) {
  updateTag('catalogo');
  for (const s of new Set(slugs.filter((v): v is string => Boolean(v)))) updateTag(`produto:${s}`);
  revalidatePath(`/admin/produtos/${id}`);
}

function mapearErroAtualizacao(erro: unknown, id: string): ResultadoAtualizarProdutoAdmin {
  if (ehApiError(erro) && erro.status === 404) { revalidatePath('/admin/produtos'); revalidatePath(`/admin/produtos/${id}`); }
  if (ehApiError(erro) && erro.codigo === 'HIERARQUIA_CATEGORIA_INVALIDA') return { ok: false, errors: { categoriaId: ['Selecione uma subcategoria de nível 2 válida.'] } };
  const r = resultadoDeErro(erro);
  if (r.errors) return { ok: false, errors: r.errors };
  if (ehApiError(erro) && (erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
    const errors = erro.erros.reduce<Record<string, string[]>>((a, i) => (i.campo && i.mensagem ? ((a[i.campo] ??= []).push(i.mensagem), a) : a), {});
    if (Object.keys(errors).length > 0) return { ok: false, errors };
  }
  return { ok: false, erro: r.erro ?? MENSAGEM_ERRO_GERAL };
}

export async function atualizarProdutoAdmin(produtoId: unknown, entrada: unknown, slugAnterior?: string): Promise<ResultadoAtualizarProdutoAdmin> {
  const id = idSchema.safeParse(produtoId);
  if (!id.success) return { ok: false, erro: 'Produto inválido.' };
  const valido = atualizarProdutoAdminSchema.safeParse(entrada);
  if (!valido.success) return { ok: false, errors: z.flattenError(valido.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'atualizarProdutoAdmin', retorno: `/admin/produtos/${id.data}` }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    produtoAdminSaidaSchema.parse((await requisitarApi({ metodo: 'patch', caminho: '/admin/produtos/{produtoId}', parametrosCaminho: { produtoId: id.data }, corpo: valido.data, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) return mapearErroAtualizacao(exec.erro, id.data);
  revalidarProduto(id.data, exec.dados.slug, slugAnterior);
  revalidatePath('/admin/produtos');
  return { ok: true, mensagem: 'Produto atualizado com sucesso.' };
}

export async function reordenarImagensProdutoAdmin(produtoId: unknown, entrada: unknown, slug?: string): Promise<ResultadoImagemProdutoAdmin> {
  const id = idSchema.safeParse(produtoId);
  if (!id.success) return { ok: false, erro: 'Produto inválido.' };
  const valido = reordenarImagensProdutoSchema.safeParse(entrada);
  if (!valido.success) return { ok: false, erro: valido.error.issues[0]?.message ?? 'Ordem das imagens inválida.' };
  const exec = await executarAcaoComSessao({ acao: 'reordenarImagensProdutoAdmin', retorno: `/admin/produtos/${id.data}` }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    listaImagensProdutoSaidaSchema.parse((await requisitarApi({ metodo: 'patch', caminho: '/admin/produtos/{produtoId}/imagens', parametrosCaminho: { produtoId: id.data }, corpo: valido.data, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 404) revalidatePath(`/admin/produtos/${id.data}`);
    return { ok: false, codigo: ehApiError(exec.erro) ? exec.erro.codigo : undefined, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidarProduto(id.data, slug);
  return { ok: true };
}

export async function removerImagemProdutoAdmin(produtoId: unknown, imagemId: unknown, slug?: string): Promise<ResultadoImagemProdutoAdmin> {
  const id = idSchema.safeParse(produtoId), img = idSchema.safeParse(imagemId);
  if (!id.success || !img.success) return { ok: false, erro: 'Identificador inválido.' };
  const exec = await executarAcaoComSessao({ acao: 'removerImagemProdutoAdmin', retorno: `/admin/produtos/${id.data}` }, async ({ tokenAcesso, cabecalhosEntrada }) => {
    await requisitarApi({ metodo: 'delete', caminho: '/admin/produtos/{produtoId}/imagens/{imagemId}', parametrosCaminho: { produtoId: id.data, imagemId: img.data }, cache: 'no-store', tokenAcesso, cabecalhosEntrada });
  });
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 404) revalidatePath(`/admin/produtos/${id.data}`);
    if (ehApiError(exec.erro) && exec.erro.codigo === 'ULTIMA_IMAGEM_PRODUTO_ATIVO') return { ok: false, codigo: 'ULTIMA_IMAGEM_PRODUTO_ATIVO', erro: 'Desative o produto antes de remover a última imagem.' };
    return { ok: false, codigo: ehApiError(exec.erro) ? exec.erro.codigo : undefined, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidarProduto(id.data, slug);
  return { ok: true };
}
