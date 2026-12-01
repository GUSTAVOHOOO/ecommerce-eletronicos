'use server';
// [UC-LOG-01] [RN-LOG-01] [AUTH-05] Server Action para iniciar separação de Pedido Pago.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { ocorrenciaSaidaSchema, type OcorrenciaSaida } from '@/lib/operacao';
import { registrarOcorrenciaSchema } from '@/lib/schemas/operacao';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoIniciarSeparacao = { ok: true } | { ok: false; erro: string };
export type ResultadoRegistrarOcorrencia = { ok: true; ocorrencia: OcorrenciaSaida } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
const idSchema = z.uuid(), separacaoSaidaSchema = z.object({ id: z.uuid(), status: z.literal('EM_SEPARACAO') });
const revalidar = (caminhoPedido: string) => { revalidatePath('/operacao/pedidos'); revalidatePath(caminhoPedido); };

export async function iniciarSeparacao(pedidoId: unknown): Promise<ResultadoIniciarSeparacao> {
  const idValido = idSchema.safeParse(pedidoId);
  if (!idValido.success) return { ok: false, erro: 'Pedido inválido.' };
  const id = idValido.data, caminhoPedido = `/operacao/pedidos/${id}`;
  const exec = await executarAcaoComSessao({ acao: 'iniciarSeparacao', retorno: '/operacao/pedidos' }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    separacaoSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/operacao/pedidos/{pedidoId}/separacao', parametrosCaminho: { pedidoId: id }, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 409) {
      revalidar(caminhoPedido);
      return { ok: false, erro: exec.erro.codigo === 'PEDIDO_COM_OCORRENCIA_ABERTA' ? 'Pedido com ocorrência aberta: resolva antes de separar.' : 'Outro operador já iniciou a separação deste pedido.' };
    }
    if (ehApiError(exec.erro) && exec.erro.status === 404) { revalidar(caminhoPedido); return { ok: false, erro: 'Pedido não encontrado.' }; }
    return { ok: false, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidar(caminhoPedido);
  return { ok: true };
}

export async function registrarOcorrencia(pedidoId: unknown, entrada: unknown): Promise<ResultadoRegistrarOcorrencia> {
  const idValido = idSchema.safeParse(pedidoId);
  if (!idValido.success) return { ok: false, erro: 'Pedido inválido.' };
  const entValida = registrarOcorrenciaSchema.safeParse(entrada);
  if (!entValida.success) return { ok: false, errors: z.flattenError(entValida.error).fieldErrors };
  const id = idValido.data, caminhoPedido = `/operacao/pedidos/${id}`;
  const exec = await executarAcaoComSessao({ acao: 'registrarOcorrencia', retorno: caminhoPedido }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    ocorrenciaSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/operacao/pedidos/{pedidoId}/ocorrencias', parametrosCaminho: { pedidoId: id }, corpo: entValida.data, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 409) { revalidar(caminhoPedido); return { ok: false, erro: exec.erro.codigo === 'OCORRENCIA_JA_ABERTA' ? 'Já existe uma ocorrência aberta para este pedido.' : 'Somente pedidos em Pago ou Em Separação podem registrar ocorrência.' }; }
    if (ehApiError(exec.erro) && exec.erro.status === 404) { revalidar(caminhoPedido); return { ok: false, erro: 'Pedido não encontrado.' }; }
    const r = resultadoDeErro(exec.erro);
    const erros = r.errors ?? (ehApiError(exec.erro) && (exec.erro.status === 400 || exec.erro.status === 422) ? exec.erro.erros.reduce<Record<string, string[]>>((a, i) => (i.campo && i.mensagem ? ((a[i.campo] ??= []).push(i.mensagem), a) : a), {}) : undefined);
    return erros && Object.keys(erros).length > 0 ? { ok: false, errors: erros } : { ok: false, erro: r.erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidar(caminhoPedido);
  return { ok: true, ocorrencia: exec.dados };
}
