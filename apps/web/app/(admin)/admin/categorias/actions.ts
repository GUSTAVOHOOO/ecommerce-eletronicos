'use server';
// [UC-ADM-01] [RN-CAT-01..03] [D-65] Server Actions de CRUD de Categorias e Subcategorias.
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { categoriaAdminSaidaSchema, type CategoriaAdminSaida } from '@/lib/admin-catalogo';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { atualizarCategoriaAdminSchema, criarCategoriaAdminSchema } from '@/lib/schemas/admin-catalogo';
import { executarAcaoComSessao, type ContextoAcaoAutenticada } from '@/lib/sessao-action';

export type ResultadoCategoriaAdmin = { ok: true; categoria?: CategoriaAdminSaida } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined>; bloqueioExclusao?: { totalSubcategorias: number; totalProdutos: number } };
const idSchema = z.uuid(), num = (v: unknown) => (typeof v === 'number' && v >= 0 ? v : 0);

function tratarFalha(erro: unknown): ResultadoCategoriaAdmin {
  if (ehApiError(erro)) {
    if (erro.status === 404) { revalidatePath('/admin/categorias'); return { ok: false, erro: 'Categoria não encontrada.' }; }
    if (erro.status === 409 && erro.codigo === 'CATEGORIA_NAO_VAZIA') {
      const sub = num(erro.extensoes.totalSubcategorias), prod = num(erro.extensoes.totalProdutos);
      return { ok: false, erro: sub > 0 || prod > 0 ? `Exclusão bloqueada: existem ${sub} subcategoria(s) e ${prod} produto(s) vinculado(s), incluindo produtos desativados.` : 'Remova as subcategorias e os produtos vinculados (incluindo desativados) antes de excluir.', bloqueioExclusao: { totalSubcategorias: sub, totalProdutos: prod } };
    }
    if (erro.status === 422 && erro.codigo === 'HIERARQUIA_CATEGORIA_INVALIDA') {
      const msg = 'Subcategorias não podem conter outras subcategorias (limite de 2 níveis).';
      return { ok: false, erro: msg, errors: { categoriaPaiId: [msg] } };
    }
    if ((erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
      const errors: Record<string, string[]> = {};
      for (const i of erro.erros) if (i.campo && i.mensagem) (errors[i.campo] ??= []).push(i.mensagem);
      if (Object.keys(errors).length > 0) return { ok: false, erro: Object.values(errors).flat()[0], errors };
    }
  }
  const r = resultadoDeErro(erro);
  return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
}

async function rodar(acao: string, op: (ctx: ContextoAcaoAutenticada) => Promise<CategoriaAdminSaida | undefined>): Promise<ResultadoCategoriaAdmin> {
  const exec = await executarAcaoComSessao({ acao, retorno: '/admin/categorias' }, op);
  if (!exec.ok) return tratarFalha(exec.erro);
  updateTag('categorias'); revalidatePath('/admin/categorias');
  return exec.dados ? { ok: true, categoria: exec.dados } : { ok: true };
}

export async function criarCategoriaAdmin(entrada: unknown): Promise<ResultadoCategoriaAdmin> {
  const ent = criarCategoriaAdminSchema.safeParse(entrada);
  if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  return rodar('criarCategoriaAdmin', async (c) => categoriaAdminSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/categorias', corpo: ent.data, cache: 'no-store', ...c })).dados));
}
export async function atualizarCategoriaAdmin(categoriaId: unknown, entrada: unknown): Promise<ResultadoCategoriaAdmin> {
  const id = idSchema.safeParse(categoriaId), ent = atualizarCategoriaAdminSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Categoria inválida.' };
  if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  return rodar('atualizarCategoriaAdmin', async (c) => categoriaAdminSaidaSchema.parse((await requisitarApi({ metodo: 'patch', caminho: '/admin/categorias/{categoriaId}', parametrosCaminho: { categoriaId: id.data }, corpo: ent.data, cache: 'no-store', ...c })).dados));
}
export async function excluirCategoriaAdmin(categoriaId: unknown): Promise<ResultadoCategoriaAdmin> {
  const id = idSchema.safeParse(categoriaId);
  if (!id.success) return { ok: false, erro: 'Categoria inválida.' };
  return rodar('excluirCategoriaAdmin', async (c) => { await requisitarApi({ metodo: 'delete', caminho: '/admin/categorias/{categoriaId}', parametrosCaminho: { categoriaId: id.data }, cache: 'no-store', ...c }); return undefined; });
}
