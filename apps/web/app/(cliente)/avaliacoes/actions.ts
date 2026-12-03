'use server';
// [UC-COM-07] [RN-AVA-01] [RN-AVA-02] [D-12] Server Actions de criação e edição de Avaliação.
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { avaliacaoClienteSaidaSchema, salvarAvaliacaoEntradaSchema, type AvaliacaoClienteSaida } from '@/lib/avaliacoes';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export interface OpcoesAcaoAvaliacao { pedidoId?: string }
export type ResultadoSalvarAvaliacao = { ok: true; avaliacao: AvaliacaoClienteSaida; aviso: string } | { ok: false; erro?: string; errors?: Record<string, string[]>; jaAvaliado?: true; avaliacaoId?: string };

const idSchema = z.uuid();
const pedidoIdValido = (o?: OpcoesAcaoAvaliacao) => { const r = idSchema.safeParse(o?.pedidoId); return r.success ? r.data : undefined; };
const revalidar = (produtoId: string, pedidoId?: string) => { updateTag('catalogo'); updateTag(`avaliacoes:${produtoId}`); revalidatePath('/avaliacoes'); if (pedidoId) revalidatePath(`/pedidos/${pedidoId}`); };
const errosPorCampo = (pares: ReadonlyArray<readonly [string, string]>): ResultadoSalvarAvaliacao => {
  const errors: Record<string, string[]> = {};
  for (const [c, m] of pares) if (c && m) (errors[c] ??= []).push(m);
  return { ok: false, erro: Object.values(errors).flat()[0] ?? MENSAGEM_ERRO_GERAL, errors };
};
const errosZod = (e: z.ZodError) => errosPorCampo(e.issues.map((i) => [typeof i.path[0] === 'string' ? i.path[0] : 'nota', i.message] as const));
const mapearErro = (erro: unknown): ResultadoSalvarAvaliacao => {
  if (ehApiError(erro) && (erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
    const pares = erro.erros.filter((e) => e.campo && e.mensagem).map((e) => [e.campo, e.mensagem] as const);
    if (pares.length > 0) return errosPorCampo(pares);
  }
  const r = resultadoDeErro(erro);
  return { ok: false, erro: r.erro ?? MENSAGEM_ERRO_GERAL, ...(r.errors ? { errors: r.errors } : {}) };
};

export async function criarAvaliacao(produtoId: unknown, entrada: unknown, opcoes?: OpcoesAcaoAvaliacao): Promise<ResultadoSalvarAvaliacao> {
  const id = idSchema.safeParse(produtoId), ent = salvarAvaliacaoEntradaSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Produto inválido.' };
  if (!ent.success) return errosZod(ent.error);
  const pedidoId = pedidoIdValido(opcoes), retorno = pedidoId ? `/pedidos/${pedidoId}` : '/avaliacoes';
  const exec = await executarAcaoComSessao({ acao: 'criarAvaliacao', retorno }, async ({ tokenAcesso, cabecalhosEntrada }) => {
    try { return { ok: true as const, avaliacao: avaliacaoClienteSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/produtos/{produtoId}/avaliacoes', parametrosCaminho: { produtoId: id.data }, corpo: ent.data, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados) }; }
    catch (erro) { if (ehApiError(erro) && erro.status === 403 && erro.codigo === 'AVALIACAO_NAO_PERMITIDA') return { ok: false as const }; throw erro; }
  });
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 409) {
      const avId = idSchema.safeParse(exec.erro.extensoes.avaliacaoId);
      revalidatePath('/avaliacoes'); if (pedidoId) revalidatePath(`/pedidos/${pedidoId}`);
      return { ok: false, jaAvaliado: true, ...(avId.success ? { avaliacaoId: avId.data } : {}), erro: 'Você já avaliou este produto. Edite a avaliação existente.' };
    }
    return ehApiError(exec.erro) && exec.erro.status === 404 ? { ok: false, erro: 'Produto não encontrado.' } : mapearErro(exec.erro);
  }
  if (!exec.dados.ok) return { ok: false, erro: 'Você só pode avaliar produtos de pedidos já entregues.' };
  revalidar(exec.dados.avaliacao.produtoId, pedidoId);
  return { ok: true, avaliacao: exec.dados.avaliacao, aviso: 'Avaliação publicada com sucesso.' };
}

export async function editarAvaliacao(avaliacaoId: unknown, entrada: unknown, opcoes?: OpcoesAcaoAvaliacao): Promise<ResultadoSalvarAvaliacao> {
  const id = idSchema.safeParse(avaliacaoId), ent = salvarAvaliacaoEntradaSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Avaliação inválida.' };
  if (!ent.success) return errosZod(ent.error);
  const pedidoId = pedidoIdValido(opcoes), retorno = pedidoId ? `/pedidos/${pedidoId}` : '/avaliacoes';
  const exec = await executarAcaoComSessao({ acao: 'editarAvaliacao', retorno }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    avaliacaoClienteSaidaSchema.parse((await requisitarApi({ metodo: 'patch', caminho: '/avaliacoes/{avaliacaoId}', parametrosCaminho: { avaliacaoId: id.data }, corpo: ent.data, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 404) { revalidatePath('/avaliacoes'); if (pedidoId) revalidatePath(`/pedidos/${pedidoId}`); return { ok: false, erro: 'Avaliação não encontrada.' }; }
    return mapearErro(exec.erro);
  }
  revalidar(exec.dados.produtoId, pedidoId);
  return { ok: true, avaliacao: exec.dados, aviso: 'Avaliação atualizada com sucesso.' };
}
