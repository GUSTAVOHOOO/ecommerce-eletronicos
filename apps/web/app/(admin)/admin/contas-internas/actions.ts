'use server';
// [UC-ADM-07] [RN-CON-05..07] [D-50] [API-18] Server Actions de gestão de contas internas.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { atualizarContaInternaSchema, contaInternaAtualizadaSaidaSchema, contaInternaComSenhaTemporariaSaidaSchema, criarContaInternaSchema, senhaTemporariaSaidaSchema, type AtualizarContaInternaEntrada, type ContaInternaSaida } from '@/lib/admin-contas';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoContaInternaAdmin = { ok: true; conta?: ContaInternaSaida; senhaTemporaria?: string | null } | { ok: false; codigo?: string; erro?: string; errors?: Record<string, string[] | undefined> };
const idSchema = z.uuid(), ROTA = '/admin/contas-internas';

function tratarFalha(erro: unknown, atualizacao?: AtualizarContaInternaEntrada): ResultadoContaInternaAdmin {
  if (ehApiError(erro)) {
    if (erro.status === 404) { revalidatePath(ROTA); return { ok: false, codigo: erro.codigo, erro: 'Conta interna não encontrada.' }; }
    if (erro.status === 409 && erro.codigo === 'AUTO_DESATIVACAO_PROIBIDA') {
      return { ok: false, codigo: erro.codigo, erro: atualizacao?.papel === 'OPERADOR_LOGISTICO' && atualizacao.ativo !== false ? 'Você não pode rebaixar o papel da própria conta.' : 'Você não pode desativar a própria conta.' };
    }
    const r = resultadoDeErro(erro); return { ok: false, codigo: erro.codigo, erro: r.erro ?? (r.errors ? undefined : MENSAGEM_ERRO_GERAL), errors: r.errors };
  }
  const r = resultadoDeErro(erro); return { ok: false, erro: r.erro ?? MENSAGEM_ERRO_GERAL, errors: r.errors };
}

export async function criarContaInternaAdmin(entrada: unknown): Promise<ResultadoContaInternaAdmin> {
  const ent = criarContaInternaSchema.safeParse(entrada);
  if (!ent.success) return { ok: false, errors: z.flattenError(ent.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'criarContaInternaAdmin', retorno: ROTA }, async (ctx) => contaInternaComSenhaTemporariaSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/contas-internas', corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalha(exec.erro);
  revalidatePath(ROTA); return { ok: true, conta: exec.dados.conta, senhaTemporaria: exec.dados.senhaTemporaria };
}
export async function atualizarContaInternaAdmin(usuarioId: unknown, entrada: unknown): Promise<ResultadoContaInternaAdmin> {
  const id = idSchema.safeParse(usuarioId), ent = atualizarContaInternaSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Conta interna inválida.' };
  if (!ent.success) return { ok: false, erro: 'Informe ao menos o papel ou a situação da conta.', errors: z.flattenError(ent.error).fieldErrors };
  const exec = await executarAcaoComSessao({ acao: 'atualizarContaInternaAdmin', retorno: ROTA }, async (ctx) => contaInternaAtualizadaSaidaSchema.parse((await requisitarApi({ metodo: 'patch', caminho: '/admin/contas-internas/{usuarioId}', parametrosCaminho: { usuarioId: id.data }, corpo: ent.data, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalha(exec.erro, ent.data);
  revalidatePath(ROTA); return { ok: true, conta: exec.dados.conta, senhaTemporaria: exec.dados.senhaTemporaria };
}
export async function redefinirSenhaContaInternaAdmin(usuarioId: unknown): Promise<ResultadoContaInternaAdmin> {
  const id = idSchema.safeParse(usuarioId);
  if (!id.success) return { ok: false, erro: 'Conta interna inválida.' };
  const exec = await executarAcaoComSessao({ acao: 'redefinirSenhaContaInternaAdmin', retorno: ROTA }, async (ctx) => senhaTemporariaSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/contas-internas/{usuarioId}/redefinicao-senha', parametrosCaminho: { usuarioId: id.data }, cache: 'no-store', ...ctx })).dados));
  if (!exec.ok) return tratarFalha(exec.erro);
  revalidatePath(ROTA); return { ok: true, senhaTemporaria: exec.dados.senhaTemporaria };
}
