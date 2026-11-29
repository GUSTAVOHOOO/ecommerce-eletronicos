import 'server-only';
import { z } from 'zod';
import { requisitarApi } from '@/lib/api';

const categoriaBase = z.object({
  id: z.uuid(),
  nome: z.string(),
  slug: z.string(),
  ordem: z.number().int(),
});
export const categoriasSchema = z.object({
  itens: z.array(categoriaBase.extend({ subcategorias: z.array(categoriaBase) })),
});
const inteiroPositivo = z.number().int().positive().safe();
export const produtoSchema = z.object({
  id: z.uuid(),
  nome: z.string(),
  slug: z.string(),
  marca: z.string(),
  categoriaId: z.uuid(),
  categoriaNome: z.string(),
  subcategoriaId: z.uuid(),
  subcategoriaNome: z.string(),
  precoOriginalCentavos: inteiroPositivo,
  precoAtualCentavos: inteiroPositivo,
  emPromocao: z.boolean(),
  emEstoque: z.boolean(),
  notaMedia: z.number().min(1).max(5).nullable(),
  totalAvaliacoes: z.number().int().nonnegative(),
  imagemPrincipalUrl: z
    .string()
    .regex(/^\/imagens\/[a-zA-Z0-9_-]+\.webp$/)
    .nullable(),
  maxParcelasSemJuros: z.number().int().min(1).max(12),
});
export const resultadoSchema = z.object({
  itens: z.array(produtoSchema),
  page: inteiroPositivo,
  size: inteiroPositivo.max(50),
  total: z.number().int().nonnegative().safe(),
  sugestoes: z.array(z.string()),
});
export type Categoria = z.infer<typeof categoriasSchema>['itens'][number];
export type Produto = z.infer<typeof produtoSchema>;
export type Parametros = Record<string, string | string[] | undefined>;
const numero = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max).safe());
const filtrosSchema = z
  .object({
    busca: z.string().trim().max(200).optional(),
    categoriaId: z.uuid().optional(),
    marca: z.string().trim().max(80).optional(),
    precoMinCentavos: numero(0).optional(),
    precoMaxCentavos: numero(0).optional(),
    notaMinima: z
      .string()
      .regex(/^[1-5](?:\.\d+)?$/)
      .transform(Number)
      .pipe(z.number().min(1).max(5))
      .optional(),
    emEstoque: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    ordenacao: z
      .enum(['RELEVANCIA', 'MENOR_PRECO', 'MAIOR_PRECO', 'MAIS_BEM_AVALIADOS', 'NOVIDADES'])
      .optional(),
    page: numero(1).optional(),
    size: numero(1, 50).optional(),
  })
  .refine(
    (v) =>
      v.precoMinCentavos === undefined ||
      v.precoMaxCentavos === undefined ||
      v.precoMinCentavos <= v.precoMaxCentavos,
  );
export function validarFiltros(params: Parametros) {
  const chaves = [
    'busca',
    'categoriaId',
    'marca',
    'precoMinCentavos',
    'precoMaxCentavos',
    'notaMinima',
    'emEstoque',
    'ordenacao',
    'page',
    'size',
  ];
  const dados = Object.fromEntries(
    chaves.flatMap((k) => {
      const v = params[k];
      return v === undefined || v === '' ? [] : [[k, v]];
    }),
  );
  return filtrosSchema.safeParse(dados);
}
export function normalizarNome(nome: string) {
  return nome
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/\s+/g, ' ');
}
export function categoriasPlanas(categorias: Categoria[]) {
  return categorias.flatMap((c) => [c, ...c.subcategorias]);
}
export async function obterCategorias() {
  const { dados } = await requisitarApi({
    caminho: '/categorias',
    metodo: 'get',
    next: { revalidate: 300, tags: ['categorias'] },
  });
  return categoriasSchema.parse(dados).itens;
}
export async function buscarProdutos(
  consulta: Record<string, string | number | boolean | undefined>,
  revalidate = 60,
) {
  const { dados } = await requisitarApi({
    caminho: '/produtos',
    metodo: 'get',
    consulta,
    next: { revalidate, tags: ['catalogo'] },
  });
  return resultadoSchema.parse(dados);
}
