// [API-01] [API-04] [API-06] [AUTH-12] [UC-ADM-11] [D-28] Leitura do Painel do Administrador no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type PainelAdminSaida = components['schemas']['PainelAdminSaida'];
export type ContagemStatusPedidoSaida = components['schemas']['ContagemStatusPedidoSaida'];
export type ProdutoEstoqueMinimoSaida = components['schemas']['ProdutoEstoqueMinimoSaida'];
const int0 = z.number().int().min(0), statusPed = z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']);
export const contagemStatusPedidoSchema = z.object({ status: statusPed, quantidade: int0 }).strict() satisfies z.ZodType<ContagemStatusPedidoSaida>;
export const produtoEstoqueMinimoSchema = z.object({ id: z.uuid(), nome: z.string(), estoque: int0, estoqueMinimo: int0 }).strict() satisfies z.ZodType<ProdutoEstoqueMinimoSaida>;
export const painelAdminSaidaSchema = z.object({ receitaDiaCentavos: z.number().int(), receitaMesCentavos: z.number().int(), ticketMedioMesCentavos: int0, pedidosPorStatus: z.array(contagemStatusPedidoSchema), produtosAbaixoEstoqueMinimo: z.array(produtoEstoqueMinimoSchema), totalPedidosAtrasados: int0, totalOcorrenciasAbertas: int0 }).strict() satisfies z.ZodType<PainelAdminSaida>;
export async function obterPainelAdmin(retorno = '/admin'): Promise<PainelAdminSaida> {
  try { return painelAdminSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/painel', cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados); } catch (e) { tratarErroDeLeitura(e, retorno); }
}
