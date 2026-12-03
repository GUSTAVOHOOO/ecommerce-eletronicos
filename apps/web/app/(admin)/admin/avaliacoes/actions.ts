'use server';
// [UC-ADM-10] [RN-AVA-04..05] [API-06] Server Actions de moderação de avaliações no painel admin.
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { avaliacaoAdminSaidaSchema, ocultarAvaliacaoEntradaSchema, type AvaliacaoAdminSaida } from '@/lib/admin-avaliacoes';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao, type ContextoAcaoAutenticada } from '@/lib/sessao-action';

export type ResultadoModeracaoAvaliacao = { ok: true; avaliacao: AvaliacaoAdminSaida } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
const idSchema = z.uuid();
function tratarFalha(erro: unknown): ResultadoModeracaoAvaliacao {
  if (ehApiError(erro)) {
    if (erro.status === 404) { revalidatePath('/admin/avaliacoes'); return { ok: false, erro: 'Avaliação não encontrada.' }; }
    if ((erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
      const errors: Record<string, string[]> = {};
      for (const i of erro.erros) if (i.campo && i.mensagem) (errors[i.campo] ??= []).push(i.mensagem);
      const primeiro = Object.values(errors).flat()[0]; if (primeiro) return { ok: false, erro: primeiro, errors };
    }
  }
  const r = resultadoDeErro(erro); return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
}
async function executarModeracao(acao: string, op: (ctx: ContextoAcaoAutenticada) => Promise<AvaliacaoAdminSaida>): Promise<ResultadoModeracaoAvaliacao> {
  const exec = await executarAcaoComSessao({ acao, retorno: '/admin/avaliacoes' }, op);
  if (!exec.ok) return tratarFalha(exec.erro);
  updateTag('catalogo'); updateTag(`avaliacoes:${exec.dados.produtoId}`); revalidatePath('/admin/avaliacoes');
  return { ok: true, avaliacao: exec.dados };
}
export async function ocultarAvaliacaoAdmin(avaliacaoId: unknown, entrada: unknown): Promise<ResultadoModeracaoAvaliacao> {
  const id = idSchema.safeParse(avaliacaoId); if (!id.success) return { ok: false, erro: 'Avaliação inválida.' };
  const ent = ocultarAvaliacaoEntradaSchema.safeParse(entrada);
  if (!ent.success) { const errors = z.flattenError(ent.error).fieldErrors; return { ok: false, erro: errors.motivo?.[0] ?? ent.error.issues[0]?.message ?? 'Informe o motivo obrigatório.', errors }; }
  return executarModeracao('adminOcultarAvaliacao', async (ctx) => avaliacaoAdminSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/avaliacoes/{avaliacaoId}/ocultacao', parametrosCaminho: { avaliacaoId: id.data }, corpo: ent.data, cache: 'no-store', ...ctx })).dados));
}
export async function exibirAvaliacaoAdmin(avaliacaoId: unknown): Promise<ResultadoModeracaoAvaliacao> {
  const id = idSchema.safeParse(avaliacaoId); if (!id.success) return { ok: false, erro: 'Avaliação inválida.' };
  return executarModeracao('adminExibirAvaliacao', async (ctx) => avaliacaoAdminSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/avaliacoes/{avaliacaoId}/exibicao', parametrosCaminho: { avaliacaoId: id.data }, cache: 'no-store', ...ctx })).dados));
}
