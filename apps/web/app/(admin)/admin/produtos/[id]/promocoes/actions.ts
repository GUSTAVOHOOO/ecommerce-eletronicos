'use server';
// [UC-ADM-04] [RN-PRC-01..03] [RN-PED-02] [API-06] Server Actions de Promoções Admin.
import { revalidatePath, updateTag } from 'next/cache';
import { z } from 'zod';
import { criarPromocaoEntradaSchema, promocaoConflitanteSchema, promocaoSaidaSchema, type PromocaoConflitanteSaida, type PromocaoSaida } from '@/lib/admin-promocoes';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao, type ContextoAcaoAutenticada } from '@/lib/sessao-action';

export type ResultadoPromocaoAdmin = { ok: true; promocao?: PromocaoSaida } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined>; codigo?: string; promocaoConflitante?: PromocaoConflitanteSaida };
const idSchema = z.uuid();

function tratarFalha(erro: unknown, caminho: string): ResultadoPromocaoAdmin {
  if (ehApiError(erro)) {
    if (erro.status === 409 && erro.codigo === 'PROMOCAO_SOBREPOSTA') {
      const conf = promocaoConflitanteSchema.safeParse(erro.extensoes.promocaoConflitante);
      return { ok: false, codigo: erro.codigo, erro: 'O período informado se sobrepõe a outra promoção deste produto.', promocaoConflitante: conf.success ? conf.data : undefined };
    }
    if (erro.status === 404 || (erro.status === 409 && (erro.codigo === 'PROMOCAO_NAO_VIGENTE' || erro.codigo === 'PROMOCAO_JA_INICIADA'))) { revalidatePath(caminho); return { ok: false, codigo: erro.codigo, erro: resultadoDeErro(erro).erro ?? MENSAGEM_ERRO_GERAL }; }
    if ((erro.status === 400 || erro.status === 422) && erro.erros.length > 0) {
      const errors = erro.erros.reduce<Record<string, string[]>>((a, i) => (i.campo && i.mensagem ? ((a[i.campo] ??= []).push(i.mensagem), a) : a), {});
      if (Object.keys(errors).length > 0) return { ok: false, codigo: erro.codigo, erro: Object.values(errors).flat()[0], errors };
    }
  }
  const r = resultadoDeErro(erro);
  return { ok: false, codigo: ehApiError(erro) ? erro.codigo : undefined, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
}

async function rodar(acao: string, produtoId: string, op: (ctx: ContextoAcaoAutenticada) => Promise<PromocaoSaida | undefined>): Promise<ResultadoPromocaoAdmin> {
  const caminho = `/admin/produtos/${produtoId}/promocoes`, exec = await executarAcaoComSessao({ acao, retorno: caminho }, op);
  if (!exec.ok) return tratarFalha(exec.erro, caminho);
  updateTag('catalogo'); revalidatePath(caminho);
  return exec.dados ? { ok: true, promocao: exec.dados } : { ok: true };
}
export async function criarPromocaoAdmin(produtoId: unknown, entrada: unknown): Promise<ResultadoPromocaoAdmin> {
  const pid = idSchema.safeParse(produtoId), ent = criarPromocaoEntradaSchema.safeParse(entrada);
  if (!pid.success) return { ok: false, erro: 'Produto inválido.' };
  if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  return rodar('adminCriarPromocao', pid.data, async (c) => promocaoSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/produtos/{produtoId}/promocoes', parametrosCaminho: { produtoId: pid.data }, corpo: ent.data, cache: 'no-store', ...c })).dados));
}
export async function encerrarPromocaoAdmin(produtoId: unknown, promocaoId: unknown): Promise<ResultadoPromocaoAdmin> {
  const pid = idSchema.safeParse(produtoId), prId = idSchema.safeParse(promocaoId);
  if (!pid.success || !prId.success) return { ok: false, erro: 'Identificador inválido.' };
  return rodar('adminEncerrarPromocao', pid.data, async (c) => promocaoSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/promocoes/{promocaoId}/encerramento', parametrosCaminho: { promocaoId: prId.data }, cache: 'no-store', ...c })).dados));
}
export async function excluirPromocaoFuturaAdmin(produtoId: unknown, promocaoId: unknown): Promise<ResultadoPromocaoAdmin> {
  const pid = idSchema.safeParse(produtoId), prId = idSchema.safeParse(promocaoId);
  if (!pid.success || !prId.success) return { ok: false, erro: 'Identificador inválido.' };
  return rodar('adminExcluirPromocaoFutura', pid.data, async (c) => { await requisitarApi({ metodo: 'delete', caminho: '/admin/promocoes/{promocaoId}', parametrosCaminho: { promocaoId: prId.data }, cache: 'no-store', ...c }); return undefined; });
}
