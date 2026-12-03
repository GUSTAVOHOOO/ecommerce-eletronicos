// [API-01] [API-04] [API-06] [UC-ADM-10] [RN-AVA-04..05] Schemas e leituras BFF de Moderação de Avaliações Admin.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type S = components['schemas'];
export type AvaliacaoAdminSaida = S['AvaliacaoAdminSaida']; export type AvaliacoesAdminPaginadasSaida = S['AvaliacoesAdminPaginadasSaida']; export type OcultarAvaliacaoEntrada = S['OcultarAvaliacaoEntrada'];
export interface ListarAvaliacoesAdminOpcoes { visibilidade?: string; nota?: number; produtoId?: string; criadoDe?: string; criadoAte?: string; page?: number; size?: number; retorno?: string; }
const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1);
export const avaliacaoAdminSaidaSchema = z.object({ id: uuid, produtoId: uuid, produtoNome: z.string(), clienteId: uuid, autorNome: z.string(), nota: z.number().int().min(1).max(5), comentario: z.string().nullable(), oculta: z.boolean(), motivoOcultacao: z.string().nullable(), ocultadaPorNome: z.string().nullable(), ocultadaEm: z.string().nullable(), criadoEm: z.string(), atualizadoEm: z.string() }) satisfies z.ZodType<AvaliacaoAdminSaida>;
export const avaliacoesAdminPaginadasSaidaSchema = z.object({ itens: z.array(avaliacaoAdminSaidaSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<AvaliacoesAdminPaginadasSaida>;
export const ocultarAvaliacaoEntradaSchema = z.object({ motivo: z.string({ error: 'Informe o motivo obrigatório para ocultar a avaliação (RN-AVA-04).' }).trim().min(5, 'Informe o motivo obrigatório com pelo menos 5 caracteres (RN-AVA-04).').max(500, 'O motivo deve ter no máximo 500 caracteres.') }) satisfies z.ZodType<OcultarAvaliacaoEntrada>;
const isoFiltro = (v: string | undefined, fimDia: boolean) => { const s = v?.trim(); if (!s) return undefined; const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T${fimDia ? '23:59:59.999' : '00:00:00'}-03:00` : s); return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined; };
export const parsePaginaAvaliacoes = (v: string | string[] | undefined) => { const s = (Array.isArray(v) ? v[0] : v)?.trim(); const n = s && /^\d+$/.test(s) ? Number(s) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };
export async function listarAvaliacoesAdmin(opcoes: ListarAvaliacoesAdminOpcoes = {}): Promise<AvaliacoesAdminPaginadasSaida> {
  const oculta = opcoes.visibilidade === 'ocultas' ? true : opcoes.visibilidade === 'visiveis' ? false : undefined;
  const nota = typeof opcoes.nota === 'number' && Number.isSafeInteger(opcoes.nota) && opcoes.nota >= 1 && opcoes.nota <= 5 ? opcoes.nota : undefined;
  const page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1, size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return avaliacoesAdminPaginadasSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/avaliacoes', consulta: { oculta, nota, produtoId: uuid.safeParse(opcoes.produtoId).data, criadoDe: isoFiltro(opcoes.criadoDe, false), criadoAte: isoFiltro(opcoes.criadoAte, true), page, size }, cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados); } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? '/admin/avaliacoes'); }
}
