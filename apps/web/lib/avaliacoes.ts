// [API-01] [API-04] [API-06] [AUTH-12] [UC-COM-07] Leituras e schemas de Avaliações no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type SalvarAvaliacaoEntrada = components['schemas']['SalvarAvaliacaoEntrada'];
export type AvaliacaoClienteSaida = components['schemas']['AvaliacaoClienteSaida'];
export type AvaliacoesClientePaginadasSaida = components['schemas']['AvaliacoesClientePaginadasSaida'];
const uuid = z.uuid();
export const salvarAvaliacaoEntradaSchema = z.object({ nota: z.number().int('Selecione uma nota de 1 a 5 estrelas.').min(1, 'Selecione uma nota de 1 a 5 estrelas.').max(5, 'Selecione uma nota de 1 a 5 estrelas.'), comentario: z.string().max(2000, 'O comentário deve ter no máximo 2.000 caracteres.').nullable().optional() }) satisfies z.ZodType<SalvarAvaliacaoEntrada>;
export const avaliacaoClienteSaidaSchema = z.object({ id: uuid, produtoId: uuid, produtoNome: z.string(), nota: z.number().int().min(1).max(5), comentario: z.string().nullable(), oculta: z.boolean(), motivoOcultacao: z.string().nullable(), criadoEm: z.string(), atualizadoEm: z.string() }) satisfies z.ZodType<AvaliacaoClienteSaida>;
export const avaliacoesClientePaginadasSchema = z.object({ itens: z.array(avaliacaoClienteSaidaSchema), page: z.number().int().min(1), size: z.number().int().min(1).max(50), total: z.number().int().min(0) }) satisfies z.ZodType<AvaliacoesClientePaginadasSaida>;

export async function listarMinhasAvaliacoes(opcoes: { page?: number; size?: number; retorno?: string } = {}): Promise<AvaliacoesClientePaginadasSaida> {
  const page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : undefined;
  const size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return avaliacoesClientePaginadasSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/avaliacoes/minhas', consulta: { page, size }, cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados); } catch (erro) { tratarErroDeLeitura(erro, opcoes.retorno ?? '/avaliacoes'); }
}

export async function mapearSlugsProdutos(produtoIds: readonly string[]): Promise<Record<string, string>> {
  if (produtoIds.length === 0) return {};
  try { const alvo = new Set(produtoIds), mapa: Record<string, string> = {}, dados = (await requisitarApi({ metodo: 'get', caminho: '/produtos', consulta: { page: 1, size: 50 }, next: { revalidate: 60, tags: ['catalogo'] } })).dados; for (const p of Array.isArray(dados?.itens) ? dados.itens : []) if (alvo.has(p.id) && typeof p.slug === 'string') mapa[p.id] = p.slug; return mapa; } catch { return {}; }
}
