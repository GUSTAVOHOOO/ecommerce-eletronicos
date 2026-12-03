// [API-01] [API-04] [API-06] [AUTH-12] [UC-ADM-07] [RN-CON-05..07] Schemas e leituras BFF de Contas Internas.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type S = components['schemas'];
export type PapelInterno = S['PapelInterno']; export type CriarContaInternaEntrada = S['CriarContaInternaEntrada']; export type AtualizarContaInternaEntrada = S['AtualizarContaInternaEntrada']; export type ContaInternaSaida = S['ContaInternaSaida'];
export type ContaInternaComSenhaTemporariaSaida = S['ContaInternaComSenhaTemporariaSaida']; export type ContaInternaAtualizadaSaida = S['ContaInternaAtualizadaSaida']; export type SenhaTemporariaSaida = S['SenhaTemporariaSaida']; export type ContasInternasPaginadasSaida = S['ContasInternasPaginadasSaida'];
export interface ListarContasInternasOpcoes { papel?: string; ativo?: boolean; page?: number; size?: number; retorno?: string; }

const uuid = z.uuid(), iso = z.iso.datetime({ offset: true });
export const papelInternoSchema = z.enum(['ADMINISTRADOR', 'OPERADOR_LOGISTICO']) satisfies z.ZodType<PapelInterno>;
export const contaInternaSaidaSchema = z.object({ id: uuid, nome: z.string().min(1), email: z.email(), papel: papelInternoSchema, ativo: z.boolean(), trocaSenhaObrigatoria: z.boolean(), ultimoAcessoEm: iso.nullable(), desativadoEm: iso.nullable(), criadoEm: iso }) satisfies z.ZodType<ContaInternaSaida>;
export const contasInternasPaginadasSaidaSchema = z.object({ itens: z.array(contaInternaSaidaSchema), page: z.number().int().min(1), size: z.number().int().min(1).max(50), total: z.number().int().min(0) }) satisfies z.ZodType<ContasInternasPaginadasSaida>;
export const contaInternaComSenhaTemporariaSaidaSchema = z.object({ conta: contaInternaSaidaSchema, senhaTemporaria: z.string().min(1) }) satisfies z.ZodType<ContaInternaComSenhaTemporariaSaida>;
export const contaInternaAtualizadaSaidaSchema = z.object({ conta: contaInternaSaidaSchema, senhaTemporaria: z.string().min(1).nullable() }) satisfies z.ZodType<ContaInternaAtualizadaSaida>;
export const senhaTemporariaSaidaSchema = z.object({ usuarioId: uuid, senhaTemporaria: z.string().min(1) }) satisfies z.ZodType<SenhaTemporariaSaida>;
export const criarContaInternaSchema = z.object({ nome: z.string({ error: 'Informe o nome completo.' }).trim().min(2, 'O nome deve ter entre 2 e 120 caracteres.').max(120, 'O nome deve ter entre 2 e 120 caracteres.'), email: z.string({ error: 'Informe um e-mail válido.' }).trim().max(254, 'Informe um e-mail válido.').pipe(z.email('Informe um e-mail válido.')).transform((v) => v.toLowerCase()), papel: papelInternoSchema }).strict() satisfies z.ZodType<CriarContaInternaEntrada>;
export const atualizarContaInternaSchema = z.object({ papel: papelInternoSchema.optional(), ativo: z.boolean().optional() }).strict().refine((d) => d.papel !== undefined || d.ativo !== undefined, { error: 'Informe ao menos o papel ou a situação da conta.' }) satisfies z.ZodType<AtualizarContaInternaEntrada>;
export const parsePaginaContas = (v: string | string[] | undefined): number => { const s = (Array.isArray(v) ? v[0] : v)?.trim(); const n = s && /^\d+$/.test(s) ? Number(s) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };

export async function listarContasInternasAdmin(opcoes: ListarContasInternasOpcoes = {}): Promise<ContasInternasPaginadasSaida> {
  const papel = papelInternoSchema.safeParse(opcoes.papel).data, page = typeof opcoes.page === 'number' && Number.isSafeInteger(opcoes.page) && opcoes.page >= 1 ? opcoes.page : 1, size = typeof opcoes.size === 'number' && Number.isSafeInteger(opcoes.size) && opcoes.size >= 1 && opcoes.size <= 50 ? opcoes.size : undefined;
  try { return contasInternasPaginadasSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/contas-internas', consulta: { papel, ativo: typeof opcoes.ativo === 'boolean' ? opcoes.ativo : undefined, page, size }, cache: 'no-store', tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() })).dados); } catch (e) { tratarErroDeLeitura(e, opcoes.retorno ?? '/admin/contas-internas'); }
}
