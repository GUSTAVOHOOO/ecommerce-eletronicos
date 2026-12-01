// [API-01] [API-04] [API-06] [AUTH-12] [UC-ADM-08] [D-57] Leituras e schemas de Pedidos Admin no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { ocorrenciaSaidaSchema, transportadoraSchema } from '@/lib/operacao';
import { pagamentoSaidaSchema } from '@/lib/pedidos';
import { UFS_BRASIL } from '@/lib/schemas/endereco';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';
type S = components['schemas'];
export type PedidoAdminResumoSaida = S['PedidoAdminResumoSaida']; export type PedidosAdminPaginadosSaida = S['PedidosAdminPaginadosSaida']; export type PedidoAdminDetalheSaida = S['PedidoAdminDetalheSaida']; export type AdminCancelarPedidoEntrada = S['AdminCancelarPedidoEntrada'];
export type PedidoAdminResumo = PedidoAdminResumoSaida & { estornoComFalha?: boolean; temEstornoComFalha?: boolean }; export type PedidosAdminPaginados = Omit<PedidosAdminPaginadosSaida, 'itens'> & { itens: PedidoAdminResumo[] };
export interface ListarPedidosAdminOpcoes { q?: string; status?: string; criadoDe?: string; criadoAte?: string; atrasado?: boolean; ocorrenciaAberta?: boolean; estornoComFalha?: boolean; page?: number; size?: number; retorno?: string; }
const DATA_DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
export function dataDiaSpParaUtcIso(v: string | undefined, fimDia: boolean): string | undefined {
  const s = v?.trim();
  if (!s) return undefined;
  if (DATA_DIA_RE.test(s)) {
    const [ano, mes, dia] = s.split('-').map(Number);
    const ref = new Date(Date.UTC(ano!, mes! - 1, dia!));
    if (ref.getUTCFullYear() !== ano || ref.getUTCMonth() !== mes! - 1 || ref.getUTCDate() !== dia) return undefined;
    return new Date(`${s}T${fimDia ? '23:59:59.999' : '00:00:00.000'}-03:00`).toISOString();
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}
export function validarPeriodoPedidos(criadoDe?: string, criadoAte?: string): string | null {
  const deRaw = criadoDe?.trim(), ateRaw = criadoAte?.trim();
  const deIso = dataDiaSpParaUtcIso(deRaw, false), ateIso = dataDiaSpParaUtcIso(ateRaw, true);
  if (deRaw && !deIso) return 'Informe uma data inicial válida no campo "De".';
  if (ateRaw && !ateIso) return 'Informe uma data final válida no campo "Até".';
  if (deIso && ateIso && Date.parse(deIso) > Date.parse(ateIso)) return 'A data inicial ("De") deve ser menor ou igual à data final ("Até").';
  return null;
}
const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1), formaPag = z.enum(['PIX', 'CARTAO_CREDITO', 'BOLETO']);
export const statusPedidoAdminSchema = z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']);
export const pedidoAdminResumoSchema = z.object({ id: uuid, numero: z.number().int(), status: statusPedidoAdminSchema, clienteId: uuid, clienteNome: z.string(), totalCentavos: int0, atrasado: z.boolean(), temOcorrenciaAberta: z.boolean(), criadoEm: z.string(), pagoEm: z.string().nullable(), estornoComFalha: z.boolean().optional(), temEstornoComFalha: z.boolean().optional() }) satisfies z.ZodType<PedidoAdminResumo>;
export const pedidosAdminPaginadosSchema = z.object({ itens: z.array(pedidoAdminResumoSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<PedidosAdminPaginados>;
export const pedidoAdminDetalheSchema = z.object({ id: uuid, numero: z.number().int(), status: statusPedidoAdminSchema, formaPagamento: formaPag, parcelas: z.number().int().min(1).max(12), subtotalCentavos: int1, descontoCupomCentavos: int0, cupomCodigo: z.string().nullable(), freteCentavos: int0, freteGratis: z.boolean(), totalCentavos: int0, pesoTotalGramas: int1, regiaoFreteDigito: z.string(), prazoEntregaDiasUteis: int1, enderecoEntrega: z.object({ destinatario: z.string(), cep: z.string(), logradouro: z.string(), numero: z.string(), complemento: z.string().nullable(), bairro: z.string(), cidade: z.string(), uf: z.enum(UFS_BRASIL) }), prazoPagamentoEm: z.string(), pagoEm: z.string().nullable(), enviadoEm: z.string().nullable(), entregueEm: z.string().nullable(), canceladoEm: z.string().nullable(), motivoCancelamento: z.string().nullable(), transportadora: transportadoraSchema.nullable(), codigoRastreio: z.string().nullable(), criadoEm: z.string(), itens: z.array(z.object({ id: uuid, produtoId: uuid, produtoNome: z.string(), produtoMarca: z.string(), quantidade: int1, precoUnitarioOriginalCentavos: int1, precoUnitarioCentavos: int1, promocaoId: uuid.nullable(), descontoCupomCentavos: int0, totalCentavos: int0, pesoUnitarioGramas: int1 })), historico: z.array(z.object({ id: uuid, statusAnterior: statusPedidoAdminSchema.nullable(), statusNovo: statusPedidoAdminSchema, autorPapel: z.enum(['CLIENTE', 'OPERADOR_LOGISTICO', 'ADMINISTRADOR', 'SISTEMA']), observacao: z.string().nullable(), criadoEm: z.string() })), pagamentos: z.array(pagamentoSaidaSchema), estornos: z.array(z.object({ id: uuid, pagamentoId: uuid, valorCentavos: int1, status: z.enum(['SOLICITADO', 'CONCLUIDO', 'FALHOU']), motivo: z.string(), concluidoEm: z.string().nullable(), criadoEm: z.string() })), cliente: z.object({ id: uuid, nome: z.string(), email: z.string().nullable(), anonimizado: z.boolean() }), atrasado: z.boolean(), ocorrencias: z.array(ocorrenciaSaidaSchema) }) satisfies z.ZodType<PedidoAdminDetalheSaida>;
export const adminCancelarPedidoSchema = z.object({ motivo: z.string({ error: 'Informe o motivo obrigatório do cancelamento (RN-CAN-02).' }).trim().min(5, 'Informe o motivo obrigatório do cancelamento (mínimo 5 caracteres).').max(500, 'O motivo deve ter no máximo 500 caracteres.') }) satisfies z.ZodType<AdminCancelarPedidoEntrada>;
const ctx = async () => ({ tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() });
const exigirUuid = (id: string) => { if (!uuid.safeParse(id).success) notFound(); return id; };
export const temEstornoComFalha = (p: PedidoAdminResumo) => Boolean(p.estornoComFalha || p.temEstornoComFalha);
export async function listarPedidosAdmin(opcoes: ListarPedidosAdminOpcoes = {}): Promise<PedidosAdminPaginados> {
  const termo = opcoes.q?.trim(), numMatch = termo?.match(/^#?(\d{1,10})$/), numero = numMatch ? Number(numMatch[1]) : undefined, clienteBusca = termo && numero === undefined ? termo.slice(0, 120) : undefined;
  const status = statusPedidoAdminSchema.safeParse(opcoes.status).data, page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1, size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  const criadoDe = dataDiaSpParaUtcIso(opcoes.criadoDe, false), criadoAte = dataDiaSpParaUtcIso(opcoes.criadoAte, true);
  const periodoInvalido = Boolean(criadoDe && criadoAte && Date.parse(criadoDe) > Date.parse(criadoAte));
  try { return pedidosAdminPaginadosSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/pedidos', consulta: { status, criadoDe: periodoInvalido ? undefined : criadoDe, criadoAte: periodoInvalido ? undefined : criadoAte, clienteBusca, numero, atrasado: opcoes.atrasado ? true : undefined, ocorrenciaAberta: opcoes.ocorrenciaAberta ? true : undefined, estornoComFalha: opcoes.estornoComFalha ? true : undefined, page, size }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? '/admin/pedidos'); }
}
export async function detalharPedidoAdmin(pedidoId: string, retorno?: string): Promise<PedidoAdminDetalheSaida> {
  const id = exigirUuid(pedidoId);
  try { return pedidoAdminDetalheSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/pedidos/{pedidoId}', parametrosCaminho: { pedidoId: id }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno ?? '/admin/pedidos'); }
}
