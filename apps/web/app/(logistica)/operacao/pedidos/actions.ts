'use server';
// [UC-LOG-01] [RN-LOG-01] [AUTH-05] Server Action para iniciar separação de Pedido Pago.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoIniciarSeparacao = { ok: true } | { ok: false; erro: string };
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
