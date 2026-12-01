'use server';
// [UC-ADM-03] [RN-EST-01..06] [API-06] Server Action para registrar entrada ou ajuste de estoque.
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { criarMovimentacaoEstoqueSchema, movimentacaoEstoqueSaidaSchema, type MovimentacaoEstoqueSaida } from '@/lib/admin-estoque';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoMovimentacaoEstoque = { ok: true; movimentacao: MovimentacaoEstoqueSaida } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
const idSchema = z.uuid();

function tratarFalhaEstoque(erro: unknown, produtoId: string): ResultadoMovimentacaoEstoque {
  if (ehApiError(erro)) {
    if (erro.status === 404) { revalidatePath('/admin/produtos'); return { ok: false, erro: 'Produto não encontrado.' }; }
    if (erro.status === 409) {
      revalidatePath(`/admin/produtos/${produtoId}/estoque`);
      const atual = typeof erro.extensoes.estoqueAtual === 'number' ? erro.extensoes.estoqueAtual : typeof erro.extensoes.disponivel === 'number' ? erro.extensoes.disponivel : null;
      const msg = atual !== null ? `Ajuste recusado (RN-EST-01): o estoque não pode ficar negativo. Estoque atual: ${atual} unidade(s).` : 'Ajuste recusado (RN-EST-01): o estoque não pode ficar negativo. Verifique o estoque atual.';
      return { ok: false, erro: msg, errors: { quantidade: [msg] } };
    }
    if ((erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
      const errors = erro.erros.reduce<Record<string, string[]>>((a, i) => (i.campo && i.mensagem ? ((a[i.campo] ??= []).push(i.mensagem), a) : a), {});
      if (Object.keys(errors).length > 0) return { ok: false, erro: Object.values(errors).flat()[0], errors };
    }
  }
  const r = resultadoDeErro(erro);
  return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
}

export async function registrarMovimentacaoEstoqueAdmin(produtoId: unknown, entrada: unknown): Promise<ResultadoMovimentacaoEstoque> {
  const id = idSchema.safeParse(produtoId), ent = criarMovimentacaoEstoqueSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Produto inválido.' };
  if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'registrarMovimentacaoEstoqueAdmin', retorno: `/admin/produtos/${id.data}/estoque` }, async (ctx) =>
    movimentacaoEstoqueSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/produtos/{produtoId}/movimentacoes-estoque', parametrosCaminho: { produtoId: id.data }, corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalhaEstoque(exec.erro, id.data);
  updateTag('catalogo'); revalidatePath(`/admin/produtos/${id.data}/estoque`);
  return { ok: true, movimentacao: exec.dados };
}
