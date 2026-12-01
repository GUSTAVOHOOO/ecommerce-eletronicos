// [API-01] [API-04] [API-06] [AUTH-12] [UC-ADM-04] [RN-PRC-01..03] Leituras e schemas de Promoções Admin.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type PromocaoSaida = components['schemas']['PromocaoSaida'];
export type PromocoesPaginadasSaida = components['schemas']['PromocoesPaginadasSaida'];
export type CriarPromocaoEntrada = components['schemas']['CriarPromocaoEntrada'];
export type PromocaoConflitanteSaida = components['schemas']['ProblemaPromocaoSobreposta']['promocaoConflitante'];
export interface ListarPromocoesOpcoes { page?: number; size?: number; retorno?: string; }

const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1), isoData = z.string().trim().refine((v) => Number.isFinite(Date.parse(v)), 'Data/hora inválida.');
export const promocaoSaidaSchema = z.object({ id: uuid, produtoId: uuid, precoPromocionalCentavos: int1, inicioEm: z.string(), fimEm: z.string(), vigente: z.boolean(), criadaEm: z.string() }) satisfies z.ZodType<PromocaoSaida>;
export const promocoesPaginadasSaidaSchema = z.object({ itens: z.array(promocaoSaidaSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<PromocoesPaginadasSaida>;
export const promocaoConflitanteSchema = z.object({ id: uuid, inicioEm: z.string(), fimEm: z.string(), precoPromocionalCentavos: int1 }) satisfies z.ZodType<PromocaoConflitanteSaida>;
export const criarPromocaoEntradaSchema = z.object({ precoPromocionalCentavos: z.number({ error: 'Informe o preço promocional.' }).int('Informe o preço em centavos inteiros.').min(1, 'O preço promocional deve ser maior que zero.'), inicioEm: isoData, fimEm: isoData }).refine((d) => Date.parse(d.fimEm) > Date.parse(d.inicioEm), { path: ['fimEm'], error: 'A data de fim deve ser posterior à data de início.' }) satisfies z.ZodType<CriarPromocaoEntrada>;

export const agoraServidorMs = () => Date.now();
export async function listarPromocoesProdutoAdmin(produtoId: string, opcoes?: string | ListarPromocoesOpcoes): Promise<PromocoesPaginadasSaida> {
  if (!uuid.safeParse(produtoId).success) notFound();
  const cfg = typeof opcoes === 'string' ? { retorno: opcoes } : (opcoes ?? {}), page = typeof cfg.page === 'number' && Number.isSafeInteger(cfg.page) && cfg.page >= 1 ? cfg.page : 1, size = typeof cfg.size === 'number' && Number.isSafeInteger(cfg.size) && cfg.size >= 1 && cfg.size <= 50 ? cfg.size : undefined;
  try { return promocoesPaginadasSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/produtos/{produtoId}/promocoes', parametrosCaminho: { produtoId }, consulta: { page, size }, cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados); } catch (e) { tratarErroDeLeitura(e, cfg.retorno ?? `/admin/produtos/${produtoId}/promocoes`); }
}
