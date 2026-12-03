'use server';
// [UC-ADM-09] [RN-LOG-03..04] [RN-CAN-02] [D-17] [P-43] Server Action de resolução de Ocorrência Admin.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { formatarDataOcorrencia, ocorrenciaSaidaSchema, resolucaoOcorrenciaSchema, resolverOcorrenciaSchema, type OcorrenciaSaida, type ResolucaoOcorrencia } from '@/lib/admin-ocorrencias';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { ROTULO_RESOLUCAO_OCORRENCIA } from '@/lib/schemas/operacao';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type DetalheConcorrenciaOcorrencia = { resolucao?: ResolucaoOcorrencia; resolvidaEm?: string };
export type ResultadoResolverOcorrencia = { ok: true; ocorrencia: OcorrenciaSaida } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined>; conflitoConcorrente?: boolean; detalheConcorrencia?: DetalheConcorrenciaOcorrencia; recarregar?: boolean };
const idSchema = z.uuid();

function tratarFalhaResolucao(erro: unknown, ocorrenciaId: string): ResultadoResolverOcorrencia {
  if (ehApiError(erro)) {
    if (erro.status === 404) { revalidatePath('/admin/ocorrencias'); return { ok: false, erro: 'Ocorrência não encontrada.', recarregar: true }; }
    if (erro.status === 409) {
      revalidatePath('/admin/ocorrencias'); revalidatePath(`/admin/ocorrencias/${ocorrenciaId}`);
      if (erro.codigo === 'OCORRENCIA_JA_RESOLVIDA') {
        const resolucao = resolucaoOcorrenciaSchema.safeParse(erro.extensoes.resolucao).data, resolvidaEm = typeof erro.extensoes.resolvidaEm === 'string' && erro.extensoes.resolvidaEm.trim() ? erro.extensoes.resolvidaEm : undefined;
        const partes = ['Esta ocorrência já foi resolvida por outro administrador.', resolucao ? `Decisão registrada: ${ROTULO_RESOLUCAO_OCORRENCIA[resolucao]}.` : null, resolvidaEm ? `Resolvida em ${formatarDataOcorrencia(resolvidaEm)}.` : null].filter(Boolean);
        return { ok: false, erro: partes.join(' '), conflitoConcorrente: true, detalheConcorrencia: { resolucao, resolvidaEm }, recarregar: true };
      }
      return { ok: false, erro: resultadoDeErro(erro).erro ?? MENSAGEM_ERRO_GERAL, recarregar: true };
    }
    if ((erro.status === 400 || erro.status === 422) && erro.erros.length > 0) { const errors = erro.erros.reduce<Record<string, string[]>>((a, i) => (i.campo && i.mensagem ? ((a[i.campo] ??= []).push(i.mensagem), a) : a), {}); if (Object.keys(errors).length > 0) return { ok: false, erro: Object.values(errors).flat()[0], errors }; }
  }
  const r = resultadoDeErro(erro);
  return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
}

export async function resolverOcorrenciaAdmin(ocorrenciaId: unknown, entrada: unknown): Promise<ResultadoResolverOcorrencia> {
  const id = idSchema.safeParse(ocorrenciaId), ent = resolverOcorrenciaSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Ocorrência inválida.' };
  if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'resolverOcorrenciaAdmin', retorno: `/admin/ocorrencias/${id.data}` }, async (ctx) =>
    ocorrenciaSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/ocorrencias/{ocorrenciaId}/resolucao', parametrosCaminho: { ocorrenciaId: id.data }, corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalhaResolucao(exec.erro, id.data);
  revalidatePath('/admin/ocorrencias'); revalidatePath(`/admin/ocorrencias/${id.data}`);
  return { ok: true, ocorrencia: exec.dados };
}
