'use server';
import { createHmac } from 'node:crypto';
import type { components } from '@loja/contrato';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { parseValidadeCartao } from '@/lib/cartao';
import { exigirPapel } from '@/lib/dal';
import { obterEnv } from '@/lib/env';
import { resultadoDeErro } from '@/lib/erros-api';
import { descartarChave, obterOuCriarChave } from '@/lib/idempotencia';
import { pagamentoSaidaSchema, type FormaPagamento, type PagamentoSaida } from '@/lib/pedidos';
import { cartaoPagamentoSchema } from '@/lib/schemas/pagamento';
import { executarAcaoComSessao } from '@/lib/sessao-action';
export interface DadosCartaoPagamento { numero: string; nomeTitular: string; validade: string; cvv: string }
export interface CriarPagamentoPedidoEntrada { formaPagamento: FormaPagamento; parcelas?: number; cartao?: DadosCartaoPagamento }
export type ResultadoCriarPagamento = { ok: true; pagamento: PagamentoSaida } | { ok: false; erro?: string; errors?: Record<string, string[]>; codigo?: string };
const entradaBaseSchema = z.object({ formaPagamento: z.enum(['PIX', 'CARTAO_CREDITO', 'BOLETO']), parcelas: z.coerce.number().int().min(1).max(12).optional(), cartao: z.record(z.string(), z.unknown()).optional() });
/** Cria tentativa de pagamento (`POST /pedidos/{pedidoId}/pagamentos`) com `Idempotency-Key` no servidor (reutilizada em retentativa da mesma tentativa; renovada para nova tentativa) sem logar/devolver cartão ou CVV. Reutilizada pela M2-16. */
export async function criarPagamentoPedido(pedidoId: string, entrada: unknown): Promise<ResultadoCriarPagamento> {
  const rota = `/checkout/${encodeURIComponent(String(pedidoId))}/pagamento`;
  await exigirPapel('CLIENTE', { retorno: rota });
  const id = z.uuid().safeParse(pedidoId), base = entradaBaseSchema.safeParse(entrada);
  if (!id.success) return { ok: false, erro: 'Pedido inválido.' };
  if (!base.success) return { ok: false, erro: 'Forma de pagamento inválida.' };
  let corpo: components['schemas']['CriarPagamentoEntrada'] = { forma: base.data.formaPagamento, parcelas: 1 };
  if (base.data.formaPagamento === 'CARTAO_CREDITO') {
    const c = cartaoPagamentoSchema.safeParse({ ...(base.data.cartao ?? {}), parcelas: base.data.parcelas ?? 1 });
    if (!c.success) return { ok: false, errors: z.flattenError(c.error).fieldErrors };
    const val = parseValidadeCartao(c.data.validade);
    if (!val) return { ok: false, errors: { validade: ['Informe a validade no formato MM/AA.'] } };
    corpo = { forma: 'CARTAO_CREDITO', parcelas: c.data.parcelas, cartao: { numero: c.data.numero, nomeTitular: c.data.nomeTitular, validadeMes: val.mes, validadeAno: val.ano, cvv: c.data.cvv } };
  }
  const exec = await executarAcaoComSessao({ acao: 'criarPagamentoPedido', retorno: rota }, async ({ tokenAcesso, cabecalhosEntrada, store }) => {
    const idempotencyKey = await obterOuCriarChave(`pag:${createHmac('sha256', obterEnv().COOKIE_SECRET).update(JSON.stringify([id.data, corpo])).digest('base64url')}`, store);
    try { const pag = pagamentoSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/pedidos/{pedidoId}/pagamentos', parametrosCaminho: { pedidoId: id.data }, corpo, idempotencyKey, cache: 'no-store', tokenAcesso, cabecalhosEntrada })).dados); await descartarChave(store); return pag; }
    catch (e) { if (ehApiError(e) && e.status >= 400 && e.status < 500 && e.codigo !== 'IDEMPOTENCIA_EM_ANDAMENTO') await descartarChave(store); throw e; }
  });
  if (!exec.ok) return { ...resultadoDeErro(exec.erro), codigo: ehApiError(exec.erro) ? exec.erro.codigo : undefined };
  revalidatePath(`/checkout/${id.data}/pagamento`); revalidatePath(`/pedidos/${id.data}`); return { ok: true, pagamento: exec.dados };
}
