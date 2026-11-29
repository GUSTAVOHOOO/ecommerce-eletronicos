import 'server-only';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';

const uuid = z.uuid();
const inteiro = z.number().int().nonnegative();
const imagem = z.object({
  id: uuid,
  arquivo: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i),
  url: z.string(),
  ordem: z.number().int(),
  principal: z.boolean(),
  larguraPx: z.number().int().positive(),
  alturaPx: z.number().int().positive(),
});
export const produtoSchema = z.object({
  id: uuid,
  nome: z.string(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  marca: z.string(),
  descricao: z.string(),
  categoriaId: uuid,
  categoriaNome: z.string(),
  subcategoriaId: uuid,
  subcategoriaNome: z.string(),
  precoOriginalCentavos: inteiro.positive(),
  precoAtualCentavos: inteiro.positive(),
  promocaoVigente: z
    .object({
      id: uuid,
      precoPromocionalCentavos: inteiro.positive(),
      inicioEm: z.string(),
      fimEm: z.string(),
    })
    .nullable(),
  opcoesParcelamento: z.array(
    z.object({
      parcelas: z.number().int().min(1).max(12),
      valorParcelaCentavos: inteiro.positive(),
      valorPrimeiraParcelaCentavos: inteiro.positive(),
      totalCentavos: inteiro.positive(),
    }),
  ),
  pesoGramas: inteiro.positive(),
  emEstoque: z.boolean(),
  estoqueDisponivel: inteiro,
  maxUnidadesPorPedido: inteiro.positive(),
  garantiaLegalDias: z.literal(90),
  garantiaContratualMeses: inteiro.positive().nullable(),
  notaMedia: z.number().min(1).max(5).nullable(),
  totalAvaliacoes: inteiro,
  imagens: z.array(imagem).max(8),
  especificacoes: z.array(
    z.object({ nome: z.string(), valor: z.string(), ordem: z.number().int() }),
  ),
});
export const comparacaoSchema = z.object({
  categoriaId: uuid,
  categoriaNome: z.string(),
  produtos: z.array(produtoSchema).max(4),
  indisponiveis: z.array(uuid).max(4),
});
const avaliacoesSchema = z.object({
  itens: z.array(
    z.object({
      id: uuid,
      autorNome: z.string(),
      nota: z.number().int().min(1).max(5),
      comentario: z.string().nullable(),
      criadoEm: z.string(),
      atualizadoEm: z.string(),
    }),
  ),
  page: inteiro.positive(),
  size: inteiro.positive().max(50),
  total: inteiro,
});
export const freteSchema = z.object({
  cep: z.string().regex(/^\d{8}$/),
  regiaoFreteDigito: z.string().regex(/^\d$/),
  pesoTotalGramas: inteiro.positive(),
  valorCentavos: inteiro,
  freteGratis: z.boolean(),
  prazoEntregaDiasUteis: inteiro.positive(),
  faltaParaFreteGratisCentavos: inteiro,
});
export type Produto = z.infer<typeof produtoSchema>;
export async function obterProduto(slug: string) {
  return produtoSchema.parse(
    (
      await requisitarApi({
        caminho: '/produtos/{slug}',
        metodo: 'get',
        parametrosCaminho: { slug },
        cache: 'no-store',
      })
    ).dados,
  );
}
export async function obterAvaliacoes(produtoId: string, page: number) {
  return avaliacoesSchema.parse(
    (
      await requisitarApi({
        caminho: '/produtos/{produtoId}/avaliacoes',
        metodo: 'get',
        parametrosCaminho: { produtoId },
        consulta: { page, size: 5 },
        cache: 'no-store',
      })
    ).dados,
  );
}
export async function compararProdutos(ids: string[]) {
  return comparacaoSchema.parse(
    (
      await requisitarApi({
        caminho: '/produtos/comparacao',
        metodo: 'get',
        consulta: { ids: ids.join(',') },
        cache: 'no-store',
      })
    ).dados,
  );
}
export const moeda = (centavos: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100);
