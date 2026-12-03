// [FORM-02] [UC-ADM-01] [UC-ADM-02] [RN-CAT-01..09] [RNF-SEG-20] Schemas Zod 4 neutros do Catálogo Admin.
import { z } from 'zod';

export const MAX_BYTES_IMAGEM = 5_242_880;
export const MAX_IMAGENS_PRODUTO = 8;
export const ESTOQUE_MINIMO_PADRAO = 5;
export const MAX_ESPECIFICACOES_PRODUTO = 50;
export const MIMES_IMAGEM_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type MimeImagemPermitido = (typeof MIMES_IMAGEM_PERMITIDOS)[number];

const txt = (min: number, max: number, msgMin: string, msgMax = `Máximo de ${max} caracteres.`) => z.string({ error: msgMin }).trim().min(min, msgMin).max(max, msgMax);
const intMin = (min: number, msg: string) => z.number({ error: msg }).int(msg).min(min, msg);
const nomeCategoria = txt(2, 80, 'O nome deve ter pelo menos 2 caracteres.', 'O nome deve ter no máximo 80 caracteres.');
const ordemNaoNegativa = intMin(0, 'A ordem deve ser um inteiro maior ou igual a zero.');
const nomeProduto = txt(2, 200, 'O nome deve ter pelo menos 2 caracteres.', 'O nome deve ter no máximo 200 caracteres.');
const marcaProduto = txt(1, 80, 'Informe a marca.', 'A marca deve ter no máximo 80 caracteres.');
const descricaoProduto = txt(1, 10_000, 'Informe a descrição.', 'A descrição deve ter no máximo 10.000 caracteres.');
const precoCentavos = intMin(1, 'O preço deve ser um inteiro maior que zero.');
const subcategoriaId = z.uuid('Selecione uma subcategoria válida.');
const pesoGramas = intMin(1, 'O peso em gramas deve ser um inteiro maior que zero.');
const estoqueMinimo = intMin(0, 'O estoque mínimo deve ser um inteiro maior ou igual a zero.');
const garantiaMeses = intMin(0, 'A garantia deve ser um inteiro entre 0 e 120 meses.').max(120, 'A garantia máxima é de 120 meses.').nullable();

export const criarCategoriaAdminSchema = z.object({
  nome: nomeCategoria,
  categoriaPaiId: z.union([z.uuid('Selecione uma categoria pai válida.'), z.literal(''), z.null()]).optional().transform((v) => (v ? v : null)),
  ordem: ordemNaoNegativa.default(0),
});
export const atualizarCategoriaAdminSchema = z.object({ nome: nomeCategoria.optional(), ordem: ordemNaoNegativa.optional() }).refine((d) => d.nome !== undefined || d.ordem !== undefined, { error: 'Informe ao menos um campo para atualizar.' });

export const especificacaoProdutoAdminSchema = z.object({
  nome: txt(1, 80, 'Informe o nome da especificação.'),
  valor: txt(1, 255, 'Informe o valor da especificação.'),
  ordem: ordemNaoNegativa.default(0),
});
const especificacoesLista = z.array(especificacaoProdutoAdminSchema).max(MAX_ESPECIFICACOES_PRODUTO, 'Máximo de 50 especificações por produto.');

export const criarProdutoAdminSchema = z.object({
  nome: nomeProduto, marca: marcaProduto, descricao: descricaoProduto, precoCentavos, categoriaId: subcategoriaId, pesoGramas,
  estoqueMinimo: estoqueMinimo.default(ESTOQUE_MINIMO_PADRAO),
  garantiaContratualMeses: garantiaMeses.optional().transform((v) => (v === undefined || v === null || v === 0 ? null : v)),
  especificacoes: especificacoesLista.optional().default([]),
});
export const atualizarProdutoAdminSchema = z.object({
  nome: nomeProduto.optional(), marca: marcaProduto.optional(), descricao: descricaoProduto.optional(),
  precoCentavos: precoCentavos.optional(), categoriaId: subcategoriaId.optional(), pesoGramas: pesoGramas.optional(),
  estoqueMinimo: estoqueMinimo.optional(),
  garantiaContratualMeses: garantiaMeses.optional().transform((v) => (v === 0 ? null : v)),
  especificacoes: especificacoesLista.optional(),
}).refine((d) => Object.values(d).some((v) => v !== undefined), { error: 'Informe ao menos um campo para atualizar.' });

export const itemOrdemImagemSchema = z.object({
  imagemId: z.uuid('Identificador de imagem inválido.'),
  ordem: intMin(1, 'A ordem deve estar entre 1 e 8.').max(MAX_IMAGENS_PRODUTO, 'A ordem deve estar entre 1 e 8.'),
  principal: z.boolean(),
});
export const reordenarImagensProdutoSchema = z.object({ imagens: z.array(itemOrdemImagemSchema).min(1, 'Informe ao menos uma imagem.').max(MAX_IMAGENS_PRODUTO, 'Máximo de 8 imagens por produto.') })
  .refine((d) => d.imagens.filter((i) => i.principal).length === 1, { path: ['imagens'], error: 'Selecione exatamente uma imagem principal.' })
  .refine((d) => new Set(d.imagens.map((i) => i.imagemId)).size === d.imagens.length, { path: ['imagens'], error: 'Não repita a mesma imagem na ordenação.' })
  .refine((d) => new Set(d.imagens.map((i) => i.ordem)).size === d.imagens.length, { path: ['imagens'], error: 'Não repita a mesma posição na ordenação.' });

export const arquivoImagemProdutoSchema = z.file({ error: 'Selecione um arquivo de imagem.' })
  .min(1, { error: 'O arquivo de imagem não pode estar vazio.' })
  .max(MAX_BYTES_IMAGEM, { error: 'A imagem deve ter no máximo 5 MB.' })
  .mime([...MIMES_IMAGEM_PERMITIDOS], { error: 'Envie uma imagem JPEG, PNG ou WebP.' });

export type CriarCategoriaAdminForm = z.input<typeof criarCategoriaAdminSchema>;
export type CriarCategoriaAdminDados = z.output<typeof criarCategoriaAdminSchema>;
export type AtualizarCategoriaAdminForm = z.input<typeof atualizarCategoriaAdminSchema>;
export type AtualizarCategoriaAdminDados = z.output<typeof atualizarCategoriaAdminSchema>;
export type EspecificacaoProdutoAdminForm = z.input<typeof especificacaoProdutoAdminSchema>;
export type EspecificacaoProdutoAdminDados = z.output<typeof especificacaoProdutoAdminSchema>;
export type CriarProdutoAdminForm = z.input<typeof criarProdutoAdminSchema>;
export type CriarProdutoAdminDados = z.output<typeof criarProdutoAdminSchema>;
export type AtualizarProdutoAdminForm = z.input<typeof atualizarProdutoAdminSchema>;
export type AtualizarProdutoAdminDados = z.output<typeof atualizarProdutoAdminSchema>;
export type ItemOrdemImagemDados = z.output<typeof itemOrdemImagemSchema>;
export type ReordenarImagensProdutoDados = z.output<typeof reordenarImagensProdutoSchema>;
