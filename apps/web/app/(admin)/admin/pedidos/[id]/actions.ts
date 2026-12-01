'use server';
// [UC-ADM-08] [RN-CAN-02] [RN-CAN-05] [AUTH-05] Server Action de cancelamento administrativo com motivo obrigatório.
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { adminCancelarPedidoSchema } from '@/lib/admin-pedidos';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro } from '@/lib/erros-api';
import { executarAcaoComSessao } from '@/lib/sessao-action';
export type ResultadoCancelarPedidoAdmin = { ok: true } | { ok: false; erro?: string; errors?: Record<string, string[] | undefined> };
const idSchema = z.uuid(), canceladoSchema = z.object({ id: z.uuid(), status: z.literal('CANCELADO') });
const revalidar = (caminhoPedido: string) => { revalidatePath('/admin/pedidos'); revalidatePath(caminhoPedido); };
export async function cancelarPedidoAdmin(pedidoId: unknown, entrada: unknown): Promise<ResultadoCancelarPedidoAdmin> {
  const idValido = idSchema.safeParse(pedidoId), entValida = adminCancelarPedidoSchema.safeParse(entrada);
  if (!idValido.success) return { ok: false, erro: 'Pedido inválido.' };
  if (!entValida.success) return { ok: false, errors: z.flattenError(entValida.error).fieldErrors };
  const id = idValido.data, caminhoPedido = `/admin/pedidos/${id}`;
  const exec = await executarAcaoComSessao({ acao: 'cancelarPedidoAdmin', retorno: caminhoPedido }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    canceladoSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/admin/pedidos/{pedidoId}/cancelamento', parametrosCaminho: { pedidoId: id }, corpo: entValida.data, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) {
    if (ehApiError(exec.erro) && exec.erro.status === 409) { revalidar(caminhoPedido); return { ok: false, erro: 'Este pedido já foi enviado, entregue ou cancelado e não pode mais ser cancelado.' }; }
    if (ehApiError(exec.erro) && exec.erro.status === 404) { revalidar(caminhoPedido); return { ok: false, erro: 'Pedido não encontrado.' }; }
    const r = resultadoDeErro(exec.erro);
    return r.errors && Object.keys(r.errors).length > 0 ? { ok: false, errors: r.errors } : { ok: false, erro: r.erro ?? MENSAGEM_ERRO_GERAL };
  }
  revalidar(caminhoPedido);
  return { ok: true };
}
