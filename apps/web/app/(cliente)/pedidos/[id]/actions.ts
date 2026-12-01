'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoCancelarPedido = { ok: true } | { ok: false; erro: string };
const idSchema = z.uuid(), cancelamentoSaidaSchema = z.object({ id: z.uuid(), status: z.literal('CANCELADO') });

export async function cancelarMeuPedido(pedidoId: unknown): Promise<ResultadoCancelarPedido> {
  const idValido = idSchema.safeParse(pedidoId);
  if (!idValido.success) return { ok: false, erro: 'Pedido inválido.' };
  const id = idValido.data, caminhoPedido = `/pedidos/${id}`;
  const exec = await executarAcaoComSessao({ acao: 'cancelarMeuPedido', retorno: caminhoPedido }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    cancelamentoSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/pedidos/{pedidoId}/cancelamento', parametrosCaminho: { pedidoId: id }, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 409) {
      revalidatePath('/pedidos'); revalidatePath(caminhoPedido);
      return { ok: false, erro: 'Este pedido já foi enviado ou entregue e não pode mais ser cancelado.' };
    }
    if (ehApiError(exec.erro) && exec.erro.status === 404) {
      revalidatePath('/pedidos'); revalidatePath(caminhoPedido);
      return { ok: false, erro: 'Pedido não encontrado.' };
    }
    return { ok: false, erro: resultadoDeErro(exec.erro).erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidatePath('/pedidos'); revalidatePath(caminhoPedido);
  return { ok: true };
}
