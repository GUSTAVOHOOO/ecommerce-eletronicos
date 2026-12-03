// [API-01] [API-04] [API-06] [UC-ADM-03] [RN-EST-01..06] Schemas e leituras BFF do Estoque Admin.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

export type TipoMovimentacaoEstoque = components['schemas']['TipoMovimentacaoEstoque'];
export type TipoMovimentacaoManualEstoque = components['schemas']['TipoMovimentacaoManualEstoque'];
export type MovimentacaoEstoqueSaida = components['schemas']['MovimentacaoEstoqueSaida'];
export type MovimentacoesEstoquePaginadasSaida = components['schemas']['MovimentacoesEstoquePaginadasSaida'];
export type CriarMovimentacaoEstoqueEntrada = components['schemas']['CriarMovimentacaoEstoqueEntrada'];
export interface ListarMovimentacoesEstoqueOpcoes { page?: number; size?: number; retorno?: string; }

const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1);
export const movimentacaoEstoqueSaidaSchema = z.object({ id: uuid, produtoId: uuid, tipo: z.enum(['ENTRADA', 'RESERVA', 'DEVOLUCAO', 'AJUSTE']), quantidade: z.number().int(), estoqueResultante: int0, motivo: z.string(), pedidoId: uuid.nullable(), autorId: uuid.nullable(), autorNome: z.string().nullable(), criadoEm: z.string() }) satisfies z.ZodType<MovimentacaoEstoqueSaida>;
export const movimentacoesEstoquePaginadasSaidaSchema = z.object({ produtoId: uuid, estoqueAtual: int0, estoqueMinimo: int0, itens: z.array(movimentacaoEstoqueSaidaSchema), page: int1, size: z.number().int().min(1).max(50), total: int0 }) satisfies z.ZodType<MovimentacoesEstoquePaginadasSaida>;
export const criarMovimentacaoEstoqueSchema = z.object({
  tipo: z.enum(['ENTRADA', 'AJUSTE'], { error: 'Selecione o tipo de movimentação.' }),
  quantidade: z.number({ error: 'Informe uma quantidade inteira diferente de zero.' }).int('Informe uma quantidade inteira.').refine((n) => n !== 0, 'A quantidade não pode ser zero.'),
  motivo: z.string({ error: 'Informe o motivo da movimentação.' }).trim().min(3, 'Informe o motivo com pelo menos 3 caracteres.').max(500, 'O motivo deve ter no máximo 500 caracteres.'),
}).refine((d) => d.tipo !== 'ENTRADA' || d.quantidade > 0, { path: ['quantidade'], error: 'Na entrada de estoque, a quantidade deve ser positiva.' }) satisfies z.ZodType<CriarMovimentacaoEstoqueEntrada>;

export async function listarMovimentacoesEstoqueAdmin(produtoId: string, opcoes: ListarMovimentacoesEstoqueOpcoes = {}): Promise<MovimentacoesEstoquePaginadasSaida> {
  if (!uuid.safeParse(produtoId).success) notFound();
  const page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1;
  const size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try {
    return movimentacoesEstoquePaginadasSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/produtos/{produtoId}/movimentacoes-estoque', parametrosCaminho: { produtoId }, consulta: { page, size }, cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados);
  } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? `/admin/produtos/${produtoId}/estoque`); }
}
