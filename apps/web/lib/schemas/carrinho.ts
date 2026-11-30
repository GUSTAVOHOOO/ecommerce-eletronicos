// [API-04] [FORM-02] [RNF-SEG-04] Schemas Zod das saídas do Carrinho alinhados a @loja/contrato.
import type { components } from '@loja/contrato';
import { z } from 'zod';

export type CalculoFreteSaida = components['schemas']['CalculoFreteSaida'];
export type ItemCarrinhoSaida = components['schemas']['ItemCarrinhoSaida'];
export type AvisoCarrinhoSaida = components['schemas']['AvisoCarrinhoSaida'];
export type TipoAvisoCarrinho = AvisoCarrinhoSaida['tipo'];
export type CarrinhoSaida = components['schemas']['CarrinhoSaida'];
export type UniaoCarrinhoSaida = components['schemas']['UniaoCarrinhoSaida'];
export const TIPOS_AVISO_CARRINHO = [
  'PRECO_ALTERADO', 'QUANTIDADE_REDUZIDA', 'PRODUTO_DESATIVADO', 'ESTOQUE_INSUFICIENTE',
] as const;

const intMin0 = z.number().int().min(0);
const intMin1 = z.number().int().min(1);
export const calculoFreteSaidaSchema = z.object({
  cep: z.string().regex(/^[0-9]{8}$/), regiaoFreteDigito: z.string().regex(/^[0-9]$/),
  pesoTotalGramas: intMin1, valorCentavos: intMin0, freteGratis: z.boolean(),
  prazoEntregaDiasUteis: intMin1, faltaParaFreteGratisCentavos: intMin0,
}) satisfies z.ZodType<CalculoFreteSaida>;
export const itemCarrinhoSaidaSchema = z.object({
  produtoId: z.uuid(), produtoNome: z.string(), produtoSlug: z.string(),
  imagemPrincipalUrl: z.string().nullable(), quantidade: intMin1,
  precoAnteriorCentavos: intMin1, precoAtualCentavos: intMin1, precoAlterado: z.boolean(),
  subtotalCentavos: intMin0, produtoDesativado: z.boolean(),
  estoqueDisponivel: intMin0, estoqueInsuficiente: z.boolean(),
}) satisfies z.ZodType<ItemCarrinhoSaida>;
export const avisoCarrinhoSaidaSchema = z.object({
  tipo: z.enum(TIPOS_AVISO_CARRINHO), produtoId: z.uuid().nullish(), mensagem: z.string(),
}) satisfies z.ZodType<AvisoCarrinhoSaida>;
export const carrinhoSaidaSchema = z.object({
  id: z.uuid().nullable(), tokenVisitante: z.string().nullable(),
  itens: z.array(itemCarrinhoSaidaSchema), subtotalCentavos: intMin0,
  descontoCupomCentavos: intMin0, cupomAplicado: z.string().nullable(),
  freteSimulado: calculoFreteSaidaSchema.nullable(), totalEstimadoCentavos: intMin0,
  avisos: z.array(avisoCarrinhoSaidaSchema),
}) satisfies z.ZodType<CarrinhoSaida>;
export const uniaoCarrinhoSaidaSchema = z.object({
  carrinho: carrinhoSaidaSchema, avisos: z.array(avisoCarrinhoSaidaSchema),
}) satisfies z.ZodType<UniaoCarrinhoSaida>;
