// [API-01] [API-04] [API-06] [AUTH-12] [UC-CAR-02] Leituras da Lista de Desejos no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type ItemListaDesejosSaida = components['schemas']['ItemListaDesejosSaida'];
export type ListaDesejosPaginadaSaida = components['schemas']['ListaDesejosPaginadaSaida'];
const uuid = z.uuid();
export const itemListaDesejosSchema = z.object({ id: uuid, produtoId: uuid, produtoNome: z.string(), produtoSlug: z.string(), imagemPrincipalUrl: z.string().nullable(), precoAtualCentavos: z.number().int().min(1), produtoDesativado: z.boolean(), emEstoque: z.boolean(), adicionadoEm: z.string() }) satisfies z.ZodType<ItemListaDesejosSaida>;
export const listaDesejosPaginadaSchema = z.object({ itens: z.array(itemListaDesejosSchema), page: z.number().int().min(1), size: z.number().int().min(1).max(50), total: z.number().int().min(0) }) satisfies z.ZodType<ListaDesejosPaginadaSaida>;

export async function listarListaDesejos(opcoes: { page?: number; size?: number; retorno?: string } = {}): Promise<ListaDesejosPaginadaSaida> {
  const page = typeof opcoes.page === 'number' && Number.isInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : undefined;
  const size = typeof opcoes.size === 'number' && Number.isInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return listaDesejosPaginadaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/lista-desejos', consulta: { page, size }, cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados); } catch (erro) { tratarErroDeLeitura(erro, opcoes.retorno ?? '/lista-desejos'); }
}
