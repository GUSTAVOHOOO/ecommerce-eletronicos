// [API-01] [API-04] [API-06] [UC-ADM-06] [RN-FRT-01..07] [D-10] [D-11] Schemas, validação contínua e leituras BFF de Frete e Limites.
import 'server-only';
import type { components } from '@loja/contrato';
import { cookies, headers } from 'next/headers';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';
import { lerCookie } from '@/lib/cookie';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type S = components['schemas'];
export type FaixaFreteEntrada = S['FaixaFreteEntrada']; export type FaixaFreteSaida = S['FaixaFreteSaida']; export type AtualizarRegiaoFreteEntrada = S['AtualizarRegiaoFreteEntrada'];
export type RegiaoFreteSaida = S['RegiaoFreteSaida']; export type ListaRegioesFreteSaida = S['ListaRegioesFreteSaida']; export type ConfiguracoesLojaSaida = S['ConfiguracoesLojaSaida']; export type AtualizarConfiguracoesLojaEntrada = S['AtualizarConfiguracoesLojaEntrada'];
export interface ErroFaixaPeso { indice: number; mensagem: string; }
const uuid = z.uuid(), int0 = z.number().int().min(0), int1 = z.number().int().min(1);
const intPos = (r: string) => z.number({ error: `${r} deve ser maior que zero.` }).int(`${r} deve ser inteiro.`).min(1, `${r} deve ser maior que zero.`);
export const digitoCepSchema = z.string().regex(/^[0-9]$/, 'Dígito de CEP inválido (use 0 a 9).');
export function validarFaixasPesoContinuas(faixas: readonly FaixaFreteEntrada[]): ErroFaixaPeso[] {
  if (faixas.length === 0) return [{ indice: 0, mensagem: 'Informe ao menos uma faixa de peso (RN-FRT-07).' }];
  const erros: ErroFaixaPeso[] = [];
  if (faixas[0]!.pesoMinGramas !== 0) erros.push({ indice: 0, mensagem: 'A primeira faixa deve começar em 0 g (RN-FRT-07).' });
  for (let i = 0; i < faixas.length; i++) {
    const f = faixas[i]!, ult = i === faixas.length - 1, ant = i > 0 ? faixas[i - 1]!.pesoMaxGramas : null;
    if (!Number.isInteger(f.pesoMinGramas) || f.pesoMinGramas < 0) erros.push({ indice: i, mensagem: 'Peso mínimo deve ser inteiro >= 0 g.' });
    if (!Number.isInteger(f.valorCentavos) || f.valorCentavos < 0) erros.push({ indice: i, mensagem: 'Valor do frete deve ser inteiro em centavos >= 0.' });
    if (ult && f.pesoMaxGramas !== null) erros.push({ indice: i, mensagem: 'A última faixa não pode ter limite superior (RN-FRT-07).' });
    if (!ult && (f.pesoMaxGramas === null || !Number.isInteger(f.pesoMaxGramas) || f.pesoMaxGramas <= f.pesoMinGramas)) erros.push({ indice: i, mensagem: 'Informe limite superior inteiro maior que o peso mínimo.' });
    if (ant !== null && f.pesoMinGramas !== ant) erros.push({ indice: i, mensagem: f.pesoMinGramas > ant ? `Buraco nas faixas entre ${ant} g e ${f.pesoMinGramas} g (RN-FRT-02).` : `Sobreposição com a faixa anterior (até ${ant} g) (RN-FRT-02).` });
  }
  return erros;
}
export const faixaFreteEntradaSchema = z.object({ pesoMinGramas: int0, pesoMaxGramas: int1.nullable(), valorCentavos: int0 }).strict() satisfies z.ZodType<FaixaFreteEntrada>;
export const faixaFreteSaidaSchema = z.object({ id: uuid, pesoMinGramas: int0, pesoMaxGramas: z.number().int().nullable(), valorCentavos: int0 }) satisfies z.ZodType<FaixaFreteSaida>;
export const regiaoFreteSaidaSchema = z.object({ id: uuid, digitoCep: digitoCepSchema, prazoEntregaDiasUteis: int1, faixas: z.array(faixaFreteSaidaSchema) }) satisfies z.ZodType<RegiaoFreteSaida>;
export const listaRegioesFreteSaidaSchema = z.object({ itens: z.array(regiaoFreteSaidaSchema).length(10) }) satisfies z.ZodType<ListaRegioesFreteSaida>;
export const atualizarRegiaoFreteSchema = z.object({ prazoEntregaDiasUteis: z.number({ error: 'Informe o prazo em dias úteis.' }).int('Prazo deve ser inteiro.').min(1, 'Prazo mínimo de 1 dia útil.').max(90, 'Prazo máximo de 90 dias úteis.'), faixas: z.array(faixaFreteEntradaSchema).min(1, 'Informe ao menos uma faixa de peso.').max(50, 'Máximo de 50 faixas por região.') }).strict().superRefine((d, ctx) => { for (const e of validarFaixasPesoContinuas(d.faixas)) ctx.addIssue({ code: 'custom', path: ['faixas', e.indice], message: e.mensagem }); }) satisfies z.ZodType<AtualizarRegiaoFreteEntrada>;
export const configuracoesLojaSaidaSchema = z.object({ freteGratisAcimaDeCentavos: int1, maxUnidadesPorProduto: int1, maxPedidosAguardando: int1, parcelaMinimaCentavos: int1, atualizadoEm: z.string() }) satisfies z.ZodType<ConfiguracoesLojaSaida>;
export const atualizarConfiguracoesLojaSchema = z.object({ freteGratisAcimaDeCentavos: intPos('Frete grátis'), maxUnidadesPorProduto: intPos('Máximo de unidades por produto').max(100, 'Máximo permitido: 100 unidades.'), maxPedidosAguardando: intPos('Máximo de pedidos aguardando').max(50, 'Máximo permitido: 50 pedidos.'), parcelaMinimaCentavos: intPos('Parcela mínima') }).strict() satisfies z.ZodType<AtualizarConfiguracoesLojaEntrada>;
const ctxLeitura = async () => ({ tokenAcesso: lerCookie(await cookies(), 'acesso'), cabecalhosEntrada: await headers() });
export const listarRegioesFreteAdmin = async (retorno = '/admin/frete'): Promise<ListaRegioesFreteSaida> => { try { return listaRegioesFreteSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/frete/regioes', cache: 'no-store', ...(await ctxLeitura()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno); } };
export const obterConfiguracoesLojaAdmin = async (retorno = '/admin/frete'): Promise<ConfiguracoesLojaSaida> => { try { return configuracoesLojaSaidaSchema.parse((await requisitarApi({ metodo: 'get', caminho: '/admin/configuracoes', cache: 'no-store', ...(await ctxLeitura()) })).dados); } catch (e) { tratarErroDeLeitura(e, retorno); } };
