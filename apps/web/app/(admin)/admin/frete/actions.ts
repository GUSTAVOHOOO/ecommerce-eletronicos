'use server';
// [UC-ADM-06] [RN-FRT-01..07] [RN-PED-03..04] [D-10] [D-11] [API-06] Server Actions de Frete e Limites da loja.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { atualizarConfiguracoesLojaSchema, atualizarRegiaoFreteSchema, configuracoesLojaSaidaSchema, digitoCepSchema, regiaoFreteSaidaSchema, type ConfiguracoesLojaSaida, type RegiaoFreteSaida } from '@/lib/admin-frete';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';

type FalhaFrete = { ok: false; erro?: string; errors?: Record<string, string[] | undefined>; errosFaixas?: Record<number, string> };
export type ResultadoAtualizarRegiaoFrete = { ok: true; regiao: RegiaoFreteSaida } | FalhaFrete;
export type ResultadoAtualizarConfiguracoes = { ok: true; configuracoes: ConfiguracoesLojaSaida } | Omit<FalhaFrete, 'errosFaixas'>;
function tratarFalhaApi(erro: unknown): FalhaFrete {
  if (ehApiError(erro) && (erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
    const errors: Record<string, string[]> = {}, errosFaixas: Record<number, string> = {};
    for (const i of erro.erros) { if (!i.campo || !i.mensagem) continue; (errors[i.campo] ??= []).push(i.mensagem); const m = i.campo.match(/^faixas(?:\[(\d+)\]|\.(\d+))/); if (m) errosFaixas[Number(m[1] ?? m[2])] ??= i.mensagem; }
    const p = Object.values(errors).flat()[0]; if (p) return { ok: false, erro: p, errors, errosFaixas: Object.keys(errosFaixas).length ? errosFaixas : undefined };
  }
  const r = resultadoDeErro(erro); return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
}
export async function atualizarRegiaoFreteAdmin(digitoCep: unknown, entrada: unknown): Promise<ResultadoAtualizarRegiaoFrete> {
  const dig = digitoCepSchema.safeParse(digitoCep); if (!dig.success) return { ok: false, erro: 'Região de frete inválida (informe dígito CEP de 0 a 9).' };
  const ent = atualizarRegiaoFreteSchema.safeParse(entrada);
  if (!ent.success) { const ef: Record<number, string> = {}; for (const i of ent.error.issues) if (i.path[0] === 'faixas' && typeof i.path[1] === 'number') ef[i.path[1]] ??= i.message; return { ok: false, erro: ent.error.issues[0]?.message ?? 'Revise as faixas de peso.', errors: z.flattenError(ent.error).fieldErrors, errosFaixas: Object.keys(ef).length ? ef : undefined }; }
  const exec = await executarAcaoComSessao({ acao: 'atualizarRegiaoFreteAdmin', retorno: '/admin/frete' }, async (ctx) => regiaoFreteSaidaSchema.parse((await requisitarApi({ metodo: 'put', caminho: '/admin/frete/regioes/{digitoCep}', parametrosCaminho: { digitoCep: dig.data }, corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalhaApi(exec.erro);
  revalidatePath('/admin/frete'); return { ok: true, regiao: exec.dados };
}
export async function atualizarConfiguracoesAdmin(entrada: unknown): Promise<ResultadoAtualizarConfiguracoes> {
  const ent = atualizarConfiguracoesLojaSchema.safeParse(entrada); if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'atualizarConfiguracoesAdmin', retorno: '/admin/frete' }, async (ctx) => configuracoesLojaSaidaSchema.parse((await requisitarApi({ metodo: 'put', caminho: '/admin/configuracoes', corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalhaApi(exec.erro);
  revalidatePath('/admin/frete'); return { ok: true, configuracoes: exec.dados };
}
