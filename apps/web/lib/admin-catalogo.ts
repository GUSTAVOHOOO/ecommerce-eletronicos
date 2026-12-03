// [API-01] [API-04] [API-06] [AUTH-12] [UC-ADM-01] [UC-ADM-02] Leituras do Catálogo Admin no BFF.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { MAX_IMAGENS_PRODUTO } from '@/lib/schemas/admin-catalogo';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type SubcategoriaAdminSaida = components['schemas']['SubcategoriaAdminSaida'];
export type CategoriaAdminSaida = components['schemas']['CategoriaAdminSaida'];
export type ListaCategoriasAdminSaida = components['schemas']['ListaCategoriasAdminSaida'];
export type ImagemProdutoSaida = components['schemas']['ImagemProdutoSaida'];
export type ListaImagensProdutoSaida = components['schemas']['ListaImagensProdutoSaida'];
export type EspecificacaoProdutoSaida = components['schemas']['EspecificacaoProdutoSaida'];
export type PromocaoVigenteSaida = components['schemas']['PromocaoVigenteSaida'];
export type ProdutoAdminSaida = components['schemas']['ProdutoAdminSaida'];
export type ProdutosAdminPaginadosSaida = components['schemas']['ProdutosAdminPaginadosSaida'];
export interface ListarProdutosAdminOpcoes { q?: string; busca?: string; categoriaId?: string; ativo?: boolean; abaixoEstoqueMinimo?: boolean; page?: number; size?: number; retorno?: string; }

const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1);
export const subcategoriaAdminSaidaSchema = z.object({ id: uuid, categoriaPaiId: uuid, nivel: z.literal(2), nome: z.string(), slug: z.string(), ordem: z.number().int(), totalProdutos: int0 }) satisfies z.ZodType<SubcategoriaAdminSaida>;
export const categoriaAdminSaidaSchema = z.object({ id: uuid, categoriaPaiId: uuid.nullable(), nivel: z.union([z.literal(1), z.literal(2)]), nome: z.string(), slug: z.string(), ordem: z.number().int(), totalProdutos: int0, subcategorias: z.array(subcategoriaAdminSaidaSchema) }) satisfies z.ZodType<CategoriaAdminSaida>;
export const listaCategoriasAdminSaidaSchema = z.object({ itens: z.array(categoriaAdminSaidaSchema) }) satisfies z.ZodType<ListaCategoriasAdminSaida>;
export const imagemProdutoSaidaSchema = z.object({ id: uuid, url: z.string(), arquivo: z.string(), ordem: z.number().int().min(1).max(MAX_IMAGENS_PRODUTO), principal: z.boolean(), larguraPx: int1, alturaPx: int1 }) satisfies z.ZodType<ImagemProdutoSaida>;
export const listaImagensProdutoSaidaSchema = z.object({ itens: z.array(imagemProdutoSaidaSchema).max(MAX_IMAGENS_PRODUTO) }) satisfies z.ZodType<ListaImagensProdutoSaida>;
export const especificacaoProdutoSaidaSchema = z.object({ nome: z.string(), valor: z.string(), ordem: z.number().int() }) satisfies z.ZodType<EspecificacaoProdutoSaida>;
export const promocaoVigenteSaidaSchema = z.object({ id: uuid, precoPromocionalCentavos: int1, inicioEm: z.string(), fimEm: z.string() }) satisfies z.ZodType<PromocaoVigenteSaida>;
export const produtoAdminSaidaSchema = z.object({ id: uuid, nome: z.string(), slug: z.string(), marca: z.string(), descricao: z.string(), categoriaId: uuid, categoriaNome: z.string(), subcategoriaId: uuid, subcategoriaNome: z.string(), precoCentavos: int1, promocaoVigente: promocaoVigenteSaidaSchema.nullable(), pesoGramas: int1, estoque: int0, estoqueMinimo: int0, abaixoEstoqueMinimo: z.boolean(), garantiaContratualMeses: z.number().int().nullable(), ativo: z.boolean(), notaMedia: z.number().nullable(), totalAvaliacoes: int0, imagens: z.array(imagemProdutoSaidaSchema), especificacoes: z.array(especificacaoProdutoSaidaSchema), criadoEm: z.string(), atualizadoEm: z.string() }) satisfies z.ZodType<ProdutoAdminSaida>;
export const produtosAdminPaginadosSaidaSchema = z.object({ itens: z.array(produtoAdminSaidaSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<ProdutosAdminPaginadosSaida>;

const ctx = async () => ({ tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() });
const exigirUuid = (id: string) => { if (!uuid.safeParse(id).success) notFound(); return id; };

export async function listarCategoriasAdmin(retorno?: string): Promise<ListaCategoriasAdminSaida> {
  try { return listaCategoriasAdminSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/categorias', cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno ?? '/admin/categorias'); }
}

export async function listarProdutosAdmin(opcoes: ListarProdutosAdminOpcoes = {}): Promise<ProdutosAdminPaginadosSaida> {
  const termo = (opcoes.q ?? opcoes.busca)?.trim();
  const busca = termo ? termo.slice(0, 200) : undefined;
  const categoriaId = uuid.safeParse(opcoes.categoriaId).data;
  const page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1;
  const size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return produtosAdminPaginadosSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/produtos', cache: 'no-store', ...(await ctx()), consulta: { busca, categoriaId, ativo: typeof opcoes.ativo === 'boolean' ? opcoes.ativo : undefined, abaixoEstoqueMinimo: typeof opcoes.abaixoEstoqueMinimo === 'boolean' ? opcoes.abaixoEstoqueMinimo : undefined, page, size } })).dados); } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? '/admin/produtos'); }
}

export async function detalharProdutoAdmin(produtoId: string, retorno?: string): Promise<ProdutoAdminSaida> {
  const id = exigirUuid(produtoId);
  try { return produtoAdminSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/produtos/{produtoId}', parametrosCaminho: { produtoId: id }, cache: 'no-store', ...(await ctx()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno ?? '/admin/produtos'); }
}
