// [API-01] [API-04] [API-06] [AUTH-12] [UC-LOG-01] Leituras da Operação Logística no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { UFS_BRASIL } from '@/lib/schemas/endereco';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type StatusOperacao = 'PAGO' | 'EM_SEPARACAO' | 'ENVIADO';
export type Transportadora = components['schemas']['Transportadora'];
export type OcorrenciaSaida = components['schemas']['OcorrenciaSaida'];
export type PedidoOperacaoResumoSaida = components['schemas']['PedidoOperacaoResumoSaida'];
export type PedidosOperacaoPaginadosSaida = components['schemas']['PedidosOperacaoPaginadosSaida'];
export type PedidoOperacaoDetalheSaida = components['schemas']['PedidoOperacaoDetalheSaida'];
export interface ListarFilaOperacaoOpcoes { status?: string; atrasado?: boolean; ocorrenciaAberta?: boolean; page?: number; size?: number; retorno?: string; }
const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1), statusPed = z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']);
export const statusOperacaoSchema = z.enum(['PAGO', 'EM_SEPARACAO', 'ENVIADO']);
export const transportadoraSchema = z.enum(['CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA']);
export const ocorrenciaSaidaSchema = z.object({ id: uuid, pedidoId: uuid, numeroPedido: z.number().int(), tipo: z.enum(['ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO']), descricao: z.string(), status: z.enum(['ABERTA', 'RESOLVIDA']), abertaPorId: uuid, abertaPorNome: z.string(), resolucao: z.enum(['SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO']).nullable(), observacaoResolucao: z.string().nullable(), resolvidaPorId: uuid.nullable(), resolvidaPorNome: z.string().nullable(), resolvidaEm: z.string().nullable(), criadoEm: z.string() }) satisfies z.ZodType<OcorrenciaSaida>;
export const pedidoOperacaoResumoSchema = z.object({ id: uuid, numero: z.number().int(), status: statusPed, totalItens: int1, itens: z.array(z.object({ nomeProduto: z.string(), quantidade: int1 })).min(1), cidade: z.string(), uf: z.enum(UFS_BRASIL), cep: z.string().regex(/^[0-9]{8}$/), pagoEm: z.string().nullable(), enviadoEm: z.string().nullable(), atrasado: z.boolean(), temOcorrenciaAberta: z.boolean(), transportadora: transportadoraSchema.nullable(), codigoRastreio: z.string().nullable() }) satisfies z.ZodType<PedidoOperacaoResumoSaida>;
export const pedidosOperacaoPaginadosSchema = z.object({ itens: z.array(pedidoOperacaoResumoSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<PedidosOperacaoPaginadosSaida>;
export const pedidoOperacaoDetalheSchema = z.object({ id: uuid, numero: z.number().int(), status: statusPed, atrasado: z.boolean(), pagoEm: z.string().nullable(), enviadoEm: z.string().nullable(), entregueEm: z.string().nullable(), prazoEntregaDiasUteis: int1, transportadora: transportadoraSchema.nullable(), codigoRastreio: z.string().nullable(), enderecoEntrega: z.object({ destinatario: z.string(), cep: z.string(), logradouro: z.string(), numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.enum(UFS_BRASIL) }), itens: z.array(z.object({ id: uuid, produtoId: uuid, produtoNome: z.string(), produtoMarca: z.string(), quantidade: int1, precoUnitarioOriginalCentavos: int1, precoUnitarioCentavos: int1, promocaoId: uuid.nullable(), descontoCupomCentavos: int0, totalCentavos: int0, pesoUnitarioGramas: int1 })), historico: z.array(z.object({ id: uuid, statusAnterior: statusPed.nullable(), statusNovo: statusPed, autorPapel: z.enum(['CLIENTE', 'OPERADOR_LOGISTICO', 'ADMINISTRADOR', 'SISTEMA']), observacao: z.string().nullable(), criadoEm: z.string() })), ocorrencias: z.array(ocorrenciaSaidaSchema) }) satisfies z.ZodType<PedidoOperacaoDetalheSaida>;
const ctx = async () => ({ tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() });
const exigirUuid = (id: string) => { if (!uuid.safeParse(id).success) notFound(); return id; };
export async function listarFilaOperacao(opcoes: ListarFilaOperacaoOpcoes = {}): Promise<PedidosOperacaoPaginadosSaida> {
  const statusValido = statusOperacaoSchema.safeParse(opcoes.status).data;
  const page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1;
  const size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return pedidosOperacaoPaginadosSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/operacao/pedidos', consulta: { status: statusValido, atrasado: typeof opcoes.atrasado === 'boolean' ? opcoes.atrasado : undefined, ocorrenciaAberta: typeof opcoes.ocorrenciaAberta === 'boolean' ? opcoes.ocorrenciaAberta : undefined, page, size }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? '/operacao/pedidos'); }
}
export async function detalharPedidoOperacao(pedidoId: string, retorno?: string): Promise<PedidoOperacaoDetalheSaida> {
  const id = exigirUuid(pedidoId);
  try { return pedidoOperacaoDetalheSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/operacao/pedidos/{pedidoId}', parametrosCaminho: { pedidoId: id }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno ?? '/operacao/pedidos'); }
}
