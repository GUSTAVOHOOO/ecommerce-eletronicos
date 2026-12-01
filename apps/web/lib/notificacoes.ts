// [API-01] [API-04] [API-06] [AUTH-12] [UC-COM-08] Leituras de Notificações no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type TipoNotificacao = components['schemas']['TipoNotificacao'];
export type NotificacaoSaida = components['schemas']['NotificacaoSaida'];
export type NotificacoesPaginadasSaida = components['schemas']['NotificacoesPaginadasSaida'];
const uuid = z.uuid();
export const tipoNotificacaoSchema = z.enum(['STATUS_PEDIDO', 'PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO', 'PEDIDO_PAGO', 'ESTOQUE_MINIMO', 'OCORRENCIA_ABERTA']);
export const notificacaoSaidaSchema = z.object({ id: uuid, tipo: tipoNotificacaoSchema, titulo: z.string(), texto: z.string(), pedidoId: uuid.nullable(), produtoId: uuid.nullable(), ocorrenciaId: uuid.nullable(), lidaEm: z.string().nullable(), criadoEm: z.string() }) satisfies z.ZodType<NotificacaoSaida>;
export const notificacoesPaginadasSchema = z.object({ itens: z.array(notificacaoSaidaSchema), page: z.number().int().min(1), size: z.number().int().min(1).max(50), total: z.number().int().min(0), totalNaoLidas: z.number().int().min(0) }) satisfies z.ZodType<NotificacoesPaginadasSaida>;

export async function listarNotificacoes(opcoes: { page?: number; size?: number; apenasNaoLidas?: boolean; retorno?: string } = {}): Promise<NotificacoesPaginadasSaida> {
  const page = typeof opcoes.page === 'number' && Number.isInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : undefined;
  const size = typeof opcoes.size === 'number' && Number.isInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return notificacoesPaginadasSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/notificacoes', consulta: { page, size, apenasNaoLidas: opcoes.apenasNaoLidas ? true : undefined }, cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados); } catch (erro) { tratarErroDeLeitura(erro, opcoes.retorno); }
}
