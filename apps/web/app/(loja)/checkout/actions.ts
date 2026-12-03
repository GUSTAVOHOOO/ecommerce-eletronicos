'use server';
import type { components } from '@loja/contrato';
import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { exigirPapel } from '@/lib/dal';
import { MENSAGEM_ERRO_GERAL, resultadoDeErro, type AcaoErro } from '@/lib/erros-api';
import { descartarChave, obterOuCriarChave } from '@/lib/idempotencia';
import { carrinhoSaidaSchema, type CalculoFreteSaida, type CarrinhoSaida } from '@/lib/schemas/carrinho';
import { cepSchema, UFS_BRASIL } from '@/lib/schemas/endereco';
import { executarAcaoComSessao } from '@/lib/sessao-action';

export type ResultadoFreteCheckout = { ok: true; carrinho: CarrinhoSaida; frete: CalculoFreteSaida | null } | { ok: false; erro: string };
export type RevisaoPedidoSaida = components['schemas']['RevisaoPedidoSaida'];
export type RevisarPedidoCheckoutEntrada = { enderecoEntregaId: string; formaPagamento: 'PIX' | 'CARTAO_CREDITO' | 'BOLETO'; parcelas?: number; cupomCodigo?: string | null };
export type ConfirmarPedidoCheckoutEntrada = RevisarPedidoCheckoutEntrada & { revisaoHash: string };
export type ResultadoRevisaoCheckout = { ok: true; revisao: RevisaoPedidoSaida } | { ok: false; erro: string; codigo?: string; acao?: AcaoErro };
export type PedidoCriadoResumo = Pick<components['schemas']['PedidoDetalheSaida'], 'id' | 'numero' | 'status' | 'formaPagamento' | 'totalCentavos'>;
export type NovosValoresConflito = z.infer<typeof novosValoresSchema>;
export type ItemSemEstoqueConflito = z.infer<typeof itensSemEstoqueSchema>[number];
export type PedidoPendenteConflito = z.infer<typeof limitePendentesSchema>['pedidosPendentes'][number];
export type ErroConfirmacaoCheckout = {
  ok: false; erro: string; codigo?: string; acao?: AcaoErro; caminho?: '/carrinho' | '/pedidos';
  novosValores?: NovosValoresConflito; itensSemEstoque?: ItemSemEstoqueConflito[]; limite?: number; pedidosPendentes?: PedidoPendenteConflito[];
};
export type ResultadoConfirmarPedido = { ok: true; pedido: PedidoCriadoResumo } | ErroConfirmacaoCheckout;

const int0 = z.number().int().min(0), int1 = z.number().int().min(1), formas = z.enum(['PIX', 'CARTAO_CREDITO', 'BOLETO']), parc = z.number().int().min(1).max(12);
const statusPed = z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']);
const revisarEntradaSchema = z.object({ enderecoEntregaId: z.uuid('Selecione um endereço de entrega válido.'), formaPagamento: formas, parcelas: z.coerce.number().pipe(parc).optional().default(1), cupomCodigo: z.string().trim().max(50).nullish().transform((v) => (v && v.length > 0 ? v : undefined)) });
const confirmarEntradaSchema = revisarEntradaSchema.extend({ revisaoHash: z.string().regex(/^[0-9a-fA-F]{64}$/, 'Revisão inválida. Atualize a revisão do pedido.') });
const pedidoCriadoSchema = z.object({ id: z.uuid(), numero: z.number().int(), status: statusPed, formaPagamento: formas, totalCentavos: int0 }) satisfies z.ZodType<PedidoCriadoResumo>;
const novosValoresSchema = z.object({ subtotalCentavos: int0, descontoCupomCentavos: int0, freteCentavos: int0, totalCentavos: int0, alteracoes: z.array(z.object({ produtoId: z.uuid().nullable().optional().default(null), motivo: z.string(), precoAnteriorCentavos: int0.nullable().optional().default(null), precoAtualCentavos: int0.nullable().optional().default(null) })) });
const itensSemEstoqueSchema = z.array(z.object({ produtoId: z.uuid(), produtoNome: z.string(), quantidadeSolicitada: int1, estoqueDisponivel: int0 }));
const limitePendentesSchema = z.object({ limite: int1, pedidosPendentes: z.array(z.object({ id: z.uuid(), numero: z.number().int(), totalCentavos: int0, prazoPagamentoEm: z.string() })) });
const revisaoSaidaSchema = z.object({
  revisaoHash: z.string().min(32).max(128), formaPagamento: formas, parcelas: parc, subtotalCentavos: int1, descontoCupomCentavos: int0, cupomCodigo: z.string().nullable(), freteCentavos: int0, freteGratis: z.boolean(), totalCentavos: int0, pesoTotalGramas: int1, regiaoFreteDigito: z.string().regex(/^[0-9]$/), prazoEntregaDiasUteis: int1,
  opcoesParcelamento: z.array(z.object({ parcelas: parc, valorParcelaCentavos: int1, valorPrimeiraParcelaCentavos: int1, totalCentavos: int1 })),
  enderecoEntrega: z.object({ destinatario: z.string(), cep: z.string().regex(/^[0-9]{8}$/), logradouro: z.string(), numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.enum(UFS_BRASIL) }),
  itens: z.array(z.object({ produtoId: z.uuid(), produtoNome: z.string(), produtoMarca: z.string(), quantidade: int1, precoUnitarioOriginalCentavos: int1, precoUnitarioCentavos: int1, promocaoId: z.uuid().nullable(), descontoCupomCentavos: int0, totalCentavos: int0, pesoUnitarioGramas: int1 })).min(1),
}) satisfies z.ZodType<RevisaoPedidoSaida>;

export async function simularFreteCheckout(cepEntrada: unknown, cupomCodigo?: string | null): Promise<ResultadoFreteCheckout> {
  await exigirPapel('CLIENTE', { retorno: '/checkout' });
  const cep = cepSchema.safeParse(cepEntrada);
  if (!cep.success) return { ok: false, erro: cep.error.issues[0]?.message ?? 'Informe um CEP válido com 8 dígitos.' };
  const exec = await executarAcaoComSessao({ acao: 'simularFreteCheckout', retorno: '/checkout' }, async ({ tokenAcesso, cabecalhosEntrada }) =>
    carrinhoSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/carrinho', cache: 'no-store', consulta: { cep: cep.data, cupomCodigo: cupomCodigo?.trim() || undefined }, tokenAcesso, cabecalhosEntrada })).dados));
  if (!exec.ok) { const r = resultadoDeErro(exec.erro); return { ok: false, erro: r.erro ?? Object.values(r.errors ?? {}).flat()[0] ?? MENSAGEM_ERRO_GERAL }; }
  return { ok: true, carrinho: exec.dados, frete: exec.dados.freteSimulado };
}

export async function revisarPedidoCheckout(entrada: RevisarPedidoCheckoutEntrada): Promise<ResultadoRevisaoCheckout> {
  await exigirPapel('CLIENTE', { retorno: '/checkout' });
  const v = revisarEntradaSchema.safeParse(entrada);
  if (!v.success) return { ok: false, erro: v.error.issues[0]?.message ?? MENSAGEM_ERRO_GERAL };
  const corpo = { enderecoEntregaId: v.data.enderecoEntregaId, formaPagamento: v.data.formaPagamento, parcelas: v.data.formaPagamento === 'CARTAO_CREDITO' ? v.data.parcelas : 1, ...(v.data.cupomCodigo ? { cupomCodigo: v.data.cupomCodigo } : {}) };
  const exec = await executarAcaoComSessao({ acao: 'revisarPedidoCheckout', retorno: '/checkout' }, async ({ tokenAcesso, cabecalhosEntrada, store }) => {
    try {
      const revisao = revisaoSaidaSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/pedidos/revisao', cache: 'no-store', corpo, tokenAcesso, cabecalhosEntrada })).dados);
      await obterOuCriarChave(revisao.revisaoHash, store); // [D-16] Idempotency-Key somente no cookie HttpOnly
      return { revisao } as const;
    } catch (erro) { if (ehApiError(erro) && erro.status === 403 && erro.codigo === 'EMAIL_NAO_VERIFICADO') return { erroApi: erro } as const; throw erro; }
  });
  if (!exec.ok || 'erroApi' in exec.dados) {
    const falha = !exec.ok ? exec.erro : exec.dados.erroApi, r = resultadoDeErro(falha);
    return { ok: false, erro: r.erro ?? Object.values(r.errors ?? {}).flat()[0] ?? MENSAGEM_ERRO_GERAL, ...(ehApiError(falha) && { codigo: falha.codigo }), ...(r.acao && { acao: r.acao }) };
  }
  return { ok: true, revisao: exec.dados.revisao };
}

export async function confirmarPedidoCheckout(entrada: ConfirmarPedidoCheckoutEntrada): Promise<ResultadoConfirmarPedido> {
  await exigirPapel('CLIENTE', { retorno: '/checkout' });
  const v = confirmarEntradaSchema.safeParse(entrada);
  if (!v.success) return { ok: false, erro: v.error.issues[0]?.message ?? MENSAGEM_ERRO_GERAL };
  const corpo: components['schemas']['CriarPedidoEntrada'] = { enderecoEntregaId: v.data.enderecoEntregaId, formaPagamento: v.data.formaPagamento, parcelas: v.data.formaPagamento === 'CARTAO_CREDITO' ? v.data.parcelas : 1, revisaoHash: v.data.revisaoHash, ...(v.data.cupomCodigo ? { cupomCodigo: v.data.cupomCodigo } : {}) };
  const exec = await executarAcaoComSessao({ acao: 'confirmarPedidoCheckout', retorno: '/checkout' }, async ({ tokenAcesso, cabecalhosEntrada, store }) => {
    const idempotencyKey = await obterOuCriarChave(v.data.revisaoHash, store); // [D-16] [ADR-0007]
    try {
      const pedido = pedidoCriadoSchema.parse((await requisitarApi({ metodo: 'post', caminho: '/pedidos', cache: 'no-store', corpo, idempotencyKey, tokenAcesso, cabecalhosEntrada })).dados);
      await descartarChave(store); return { pedido } as const;
    } catch (erro) {
      if (ehApiError(erro) && erro.status === 403 && erro.codigo === 'EMAIL_NAO_VERIFICADO') return { erroApi: erro } as const;
      if (ehApiError(erro) && (erro.status === 409 || erro.status === 422) && erro.codigo !== 'IDEMPOTENCIA_EM_ANDAMENTO') await descartarChave(store);
      throw erro;
    }
  });
  if (!exec.ok || 'erroApi' in exec.dados) {
    const falha = !exec.ok ? exec.erro : exec.dados.erroApi, r = resultadoDeErro(falha);
    const base: ErroConfirmacaoCheckout = { ok: false, erro: r.erro ?? Object.values(r.errors ?? {}).flat()[0] ?? MENSAGEM_ERRO_GERAL, ...(ehApiError(falha) && { codigo: falha.codigo }), ...(r.acao && { acao: r.acao }) };
    if (!ehApiError(falha)) return base;
    if (falha.codigo === 'VALORES_ALTERADOS') { const p = novosValoresSchema.safeParse(falha.extensoes.novosValores); return { ...base, ...(p.success && { novosValores: p.data }) }; }
    if (falha.codigo === 'ESTOQUE_INSUFICIENTE') { const p = itensSemEstoqueSchema.safeParse(falha.extensoes.itensSemEstoque); return { ...base, caminho: '/carrinho', itensSemEstoque: p.success ? p.data : [] }; }
    if (falha.codigo === 'LIMITE_PEDIDOS_PENDENTES') { const p = limitePendentesSchema.safeParse(falha.extensoes); return { ...base, caminho: '/pedidos', ...(p.success && p.data) }; }
    return base;
  }
  revalidatePath('/carrinho'); revalidatePath('/pedidos'); revalidateTag('catalogo', 'max');
  return { ok: true, pedido: exec.dados.pedido };
}
