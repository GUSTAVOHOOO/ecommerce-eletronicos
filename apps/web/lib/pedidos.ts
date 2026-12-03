// [API-01] [API-04] [API-06] [AUTH-12] [UC-COM-02] Leituras de Pedidos e Pagamentos no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { UFS_BRASIL } from '@/lib/schemas/endereco';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type StatusPedido = components['schemas']['StatusPedido'];
export type FormaPagamento = components['schemas']['FormaPagamento'];
export type PagamentoSaida = components['schemas']['PagamentoSaida'];
export type PedidoResumoSaida = components['schemas']['PedidoResumoSaida'];
export type PedidosPaginadosSaida = components['schemas']['PedidosPaginadosSaida'];
export type PedidoDetalheSaida = components['schemas']['PedidoDetalheSaida'];
export interface ListarMeusPedidosOpcoes { status?: string; page?: number; size?: number; retorno?: string; }
const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1), statusPed = z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']), formaPag = z.enum(['PIX', 'CARTAO_CREDITO', 'BOLETO']);
export const pagamentoSaidaSchema = z.object({ id: uuid, pedidoId: uuid, forma: formaPag, status: z.enum(['PENDENTE', 'APROVADO', 'RECUSADO', 'EXPIRADO', 'CANCELADO', 'ESTORNADO']), valorCentavos: int1, parcelas: z.number().int().min(1).max(12), cartaoBandeira: z.string().nullable(), cartaoUltimos4: z.string().nullable(), pixCopiaECola: z.string().nullable(), boletoLinhaDigitavel: z.string().nullable(), expiraEm: z.string().nullable(), motivoRecusa: z.string().nullable(), aprovadoEm: z.string().nullable(), criadoEm: z.string() }) satisfies z.ZodType<PagamentoSaida>;
const pedidoResumoSchema = z.object({ id: uuid, numero: z.number().int(), status: statusPed, formaPagamento: formaPag, totalCentavos: int0, totalItens: int1, prazoPagamentoEm: z.string(), criadoEm: z.string() }) satisfies z.ZodType<PedidoResumoSaida>;
const pedidosPaginadosSchema = z.object({ itens: z.array(pedidoResumoSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<PedidosPaginadosSaida>;
const listaPagamentosSchema = z.object({ itens: z.array(pagamentoSaidaSchema) });
const pedidoDetalheSchema = z.object({ id: uuid, numero: z.number().int(), status: statusPed, formaPagamento: formaPag, parcelas: z.number().int().min(1).max(12), subtotalCentavos: int1, descontoCupomCentavos: int0, cupomCodigo: z.string().nullable(), freteCentavos: int0, freteGratis: z.boolean(), totalCentavos: int0, pesoTotalGramas: int1, regiaoFreteDigito: z.string(), prazoEntregaDiasUteis: int1, enderecoEntrega: z.object({ destinatario: z.string(), cep: z.string(), logradouro: z.string(), numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.enum(UFS_BRASIL) }), prazoPagamentoEm: z.string(), pagoEm: z.string().nullable(), enviadoEm: z.string().nullable(), entregueEm: z.string().nullable(), canceladoEm: z.string().nullable(), motivoCancelamento: z.string().nullable(), transportadora: z.enum(['CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA']).nullable(), codigoRastreio: z.string().nullable(), criadoEm: z.string(), itens: z.array(z.object({ id: uuid, produtoId: uuid, produtoNome: z.string(), produtoMarca: z.string(), quantidade: int1, precoUnitarioOriginalCentavos: int1, precoUnitarioCentavos: int1, promocaoId: uuid.nullable(), descontoCupomCentavos: int0, totalCentavos: int0, pesoUnitarioGramas: int1 })), historico: z.array(z.object({ id: uuid, statusAnterior: statusPed.nullable(), statusNovo: statusPed, autorPapel: z.enum(['CLIENTE', 'OPERADOR_LOGISTICO', 'ADMINISTRADOR', 'SISTEMA']), observacao: z.string().nullable(), criadoEm: z.string() })), pagamentos: z.array(pagamentoSaidaSchema), estornos: z.array(z.object({ id: uuid, pagamentoId: uuid, valorCentavos: int1, status: z.enum(['SOLICITADO', 'CONCLUIDO', 'FALHOU']), motivo: z.string(), concluidoEm: z.string().nullable(), criadoEm: z.string() })) }) satisfies z.ZodType<PedidoDetalheSaida>;
const ctx = async () => ({ tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() });
const exigirUuid = (id: string) => { if (!uuid.safeParse(id).success) notFound(); return id; };
export async function listarMeusPedidos(opcoes: ListarMeusPedidosOpcoes = {}): Promise<PedidosPaginadosSaida> {
  const statusValido = statusPed.safeParse(opcoes.status).data;
  const page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1;
  const size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try {
    return pedidosPaginadosSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/pedidos', consulta: { status: statusValido, page, size }, cache: 'no-store', ...(await ctx()) })).dados);
  } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? '/pedidos'); }
}
export async function detalharMeuPedido(pedidoId: string, retorno?: string): Promise<PedidoDetalheSaida> {
  try { return pedidoDetalheSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/pedidos/{pedidoId}', parametrosCaminho: { pedidoId: exigirUuid(pedidoId) }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno); }
}
export async function listarPagamentosPedido(pedidoId: string, retorno?: string): Promise<PagamentoSaida[]> {
  try { return listaPagamentosSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/pedidos/{pedidoId}/pagamentos', parametrosCaminho: { pedidoId: exigirUuid(pedidoId) }, cache: 'no-store', ...(await ctx()) })).dados).itens; } catch (e) { tratarErroDeLeitura(e, retorno); }
}
export async function detalharPagamento(pedidoId: string, pagamentoId: string, retorno?: string): Promise<PagamentoSaida> {
  try { return pagamentoSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/pedidos/{pedidoId}/pagamentos/{pagamentoId}', parametrosCaminho: { pedidoId: exigirUuid(pedidoId), pagamentoId: exigirUuid(pagamentoId) }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno); }
}
