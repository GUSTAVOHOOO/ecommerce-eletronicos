// [API-01] [API-04] [API-06] [UC-ADM-09] [RN-LOG-02..04] Leituras BFF e schemas de Ocorrências Admin.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { ocorrenciaSaidaSchema } from '@/lib/operacao';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type S = components['schemas'];
export type OcorrenciaSaida = S['OcorrenciaSaida']; export type OcorrenciasPaginadasSaida = S['OcorrenciasPaginadasSaida']; export type StatusOcorrencia = S['StatusOcorrencia']; export type TipoOcorrencia = S['TipoOcorrencia']; export type ResolucaoOcorrencia = S['ResolucaoOcorrencia']; export type ResolverOcorrenciaEntrada = S['ResolverOcorrenciaEntrada'];
export interface ListarOcorrenciasAdminOpcoes { status?: string; tipo?: string; pedidoId?: string; page?: number; size?: number; retorno?: string; }
const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1);
export { ocorrenciaSaidaSchema };
export const statusOcorrenciaSchema = z.enum(['ABERTA', 'RESOLVIDA']), tipoOcorrenciaSchema = z.enum(['ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO']), resolucaoOcorrenciaSchema = z.enum(['SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO']);
export const ocorrenciasPaginadasSaidaSchema = z.object({ itens: z.array(ocorrenciaSaidaSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<OcorrenciasPaginadasSaida>;
export const resolverOcorrenciaSchema = z.object({ resolucao: z.enum(['SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO'], { error: 'Escolha entre liberar a separação ou cancelar o pedido.' }), observacao: z.string({ error: 'Informe a observação ou motivo obrigatório.' }).trim().max(500, 'Informe no máximo 500 caracteres.') }).superRefine((d, c) => { if (d.observacao.length < 5) c.addIssue({ code: 'custom', path: ['observacao'], message: d.resolucao === 'PEDIDO_CANCELADO' ? 'Informe o motivo do cancelamento com pelo menos 5 caracteres.' : 'Informe a observação da liberação com pelo menos 5 caracteres.' }); }) satisfies z.ZodType<ResolverOcorrenciaEntrada>;
const ctx = async () => ({ tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() });
const exigirUuid = (id: string) => { if (!uuid.safeParse(id).success) notFound(); return id; };
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
export const formatarDataOcorrencia = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : DATA_BR.format(d); };
export const parsePaginaOcorrencias = (v: string | string[] | undefined) => { const s = (Array.isArray(v) ? v[0] : v)?.trim(); const n = s && /^\d+$/.test(s) ? Number(s) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };
export async function listarOcorrenciasAdmin(opcoes: ListarOcorrenciasAdminOpcoes = {}): Promise<OcorrenciasPaginadasSaida> {
  const status = statusOcorrenciaSchema.safeParse(opcoes.status).data, tipo = tipoOcorrenciaSchema.safeParse(opcoes.tipo).data, pedidoId = uuid.safeParse(opcoes.pedidoId).data, page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1, size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return ocorrenciasPaginadasSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/ocorrencias', consulta: { status, tipo, pedidoId, page, size }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? '/admin/ocorrencias'); }
}
export async function detalharOcorrenciaAdmin(ocorrenciaId: string, retorno?: string): Promise<OcorrenciaSaida> { const id = exigirUuid(ocorrenciaId); try { return ocorrenciaSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/ocorrencias/{ocorrenciaId}', parametrosCaminho: { ocorrenciaId: id }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno ?? '/admin/ocorrencias'); } }
