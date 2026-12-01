'use server';
// [UC-ADM-05] [RN-PRC-04..15] [API-06] Server Actions de criação e edição de Cupons Admin.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { atualizarCupomSchema, criarCupomSchema, cupomAdminSaidaSchema, type CupomAdminSaida } from '@/lib/admin-cupons';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoCupomAdmin = { ok: true; cupom: CupomAdminSaida } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
const idSchema = z.uuid();
function tratarFalhaCupom(erro: unknown, cupomId?: string): ResultadoCupomAdmin {
  if (ehApiError(erro)) {
    if (erro.status === 404) { revalidatePath('/admin/cupons'); return { ok: false, erro: 'Cupom não encontrado.' }; }
    if (erro.status === 409 && erro.codigo === 'CUPOM_JA_UTILIZADO') { if (cupomId) revalidatePath(`/admin/cupons/${cupomId}`); return { ok: false, erro: 'Cupom já utilizado (RN-PRC-15): apenas validade, limite de usos e situação podem ser alterados.' }; }
    if ((erro.status === 400 || erro.status === 422) && erro.erros.length > 0) { const errors = erro.erros.reduce<Record<string, string[]>>((a, i) => (i.campo && i.mensagem ? ((a[i.campo] ??= []).push(i.mensagem), a) : a), {}); if (Object.keys(errors).length > 0) return { ok: false, erro: Object.values(errors).flat()[0], errors }; }
  }
  const r = resultadoDeErro(erro); return { ok: false, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
}
export async function criarCupomAdmin(entrada: unknown): Promise<ResultadoCupomAdmin> {
  const ent = criarCupomSchema.safeParse(entrada); if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'criarCupomAdmin', retorno: '/admin/cupons' }, async (ctx) => cupomAdminSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/cupons', corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalhaCupom(exec.erro);
  revalidatePath('/admin/cupons'); return { ok: true, cupom: exec.dados };
}
export async function atualizarCupomAdmin(cupomId: unknown, entrada: unknown): Promise<ResultadoCupomAdmin> {
  const id = idSchema.safeParse(cupomId), ent = atualizarCupomSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Cupom inválido.' }; if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'atualizarCupomAdmin', retorno: `/admin/cupons/${id.data}` }, async (ctx) => cupomAdminSaidaSchema.parse((await requisitarApi({ metodo: 'patch', caminho: '/admin/cupons/{cupomId}', parametrosCaminho: { cupomId: id.data }, corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalhaCupom(exec.erro, id.data);
  revalidatePath('/admin/cupons'); revalidatePath(`/admin/cupons/${id.data}`); return { ok: true, cupom: exec.dados };
}
