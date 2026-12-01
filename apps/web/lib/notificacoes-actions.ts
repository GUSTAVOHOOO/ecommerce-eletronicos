'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { notificacaoSaidaSchema, type NotificacaoSaida } from '@/lib/notificacoes';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoMarcarNotificacao = { ok: true; notificacao: NotificacaoSaida } | { ok: false; erro: string; naoEncontrada?: boolean };
export type ResultadoMarcarTodasNotificacoes = { ok: true } | { ok: false; erro: string };
const idSchema = z.uuid(), CAMINHOS = new Set(['/notificacoes', '/operacao/notificacoes', '/admin/notificacoes']);
const resolverCaminho = (caminho?: string) => (caminho && CAMINHOS.has(caminho) ? caminho : '/notificacoes');

export async function marcarNotificacaoLida(notificacaoId: unknown, caminho?: string): Promise<ResultadoMarcarNotificacao> {
  const idValido = idSchema.safeParse(notificacaoId);
  if (!idValido.success) return { ok: false, erro: 'Notificação inválida.' };
  const destino = resolverCaminho(caminho);
  const exec = await executarAcaoComSessao({ acao: 'marcarNotificacaoLida', retorno: destino }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    notificacaoSaidaSchema.parse((await requisitarApi({ metodo: 'patch', caminho: '/notificacoes/{notificacaoId}/leitura', parametrosCaminho: { notificacaoId: idValido.data }, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 404) { revalidatePath(destino); return { ok: false, naoEncontrada: true, erro: 'Esta notificação não está mais disponível.' }; }
    return { ok: false, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidatePath(destino);
  return { ok: true, notificacao: exec.dados };
}
export async function marcarTodasNotificacoesLidas(caminho?: string): Promise<ResultadoMarcarTodasNotificacoes> {
  const destino = resolverCaminho(caminho);
  const exec = await executarAcaoComSessao({ acao: 'marcarTodasNotificacoesLidas', retorno: destino }, async ({ tokenAcesso, cabecalhosEntrada }) => { await requisitarApi({ metodo: 'post', caminho: '/notificacoes/leitura-todas', cache: 'no-store', tokenAcesso, cabecalhosEntrada }); });
  if (!exec.ok) return { ok: false, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  revalidatePath(destino);
  return { ok: true };
}
