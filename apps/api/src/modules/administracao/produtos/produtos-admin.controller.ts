import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { ProdutosAdminService } from './produtos-admin.service.js';

const INT4 = 2_147_483_647;
const texto = (min: number, max: number) => z.string().trim().min(min).max(max);
const especificacao = z.strictObject({
  nome: texto(1, 80),
  valor: texto(1, 255),
  ordem: z.number().int().min(0).max(32_767).optional(),
});
const campos = {
  nome: texto(2, 200),
  marca: texto(1, 80),
  descricao: texto(1, 10_000),
  precoCentavos: z.number().int().min(1),
  categoriaId: z.uuid(),
  pesoGramas: z.number().int().min(1).max(INT4),
  estoqueMinimo: z.number().int().min(0).max(INT4).optional(),
  garantiaContratualMeses: z.number().int().min(1).max(120).nullable().optional(),
  especificacoes: z
    .array(especificacao)
    .max(50)
    .refine((l) => new Set(l.map((e) => e.nome.toLowerCase())).size === l.length, 'Há Especificações com nome repetido.')
    .optional(),
};
const criarSchema = z.strictObject(campos);
const atualizarSchema = z
  .strictObject(campos)
  .partial()
  .refine((e) => Object.keys(e).length > 0, 'Informe ao menos um campo.');

const inteiro = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');
const listaSchema = z.strictObject({
  busca: z.string().trim().max(200).optional(),
  categoriaId: z.uuid().optional(),
  ativo: booleano.optional(),
  abaixoEstoqueMinimo: booleano.optional(),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});

export type CriarProduto = z.output<typeof criarSchema>;
export type AtualizarProduto = z.output<typeof atualizarSchema>;
export type FiltroProdutos = z.output<typeof listaSchema>;

/** UC-ADM-02: Produtos no painel. */
@Controller('admin/produtos')
@Papeis('ADMINISTRADOR')
export class ProdutosAdminController {
  constructor(@Inject(ProdutosAdminService) private readonly service: ProdutosAdminService) {}

  @Get()
  listar(@Query() query: unknown) {
    return this.service.listar(validarEntrada(listaSchema, query));
  }

  @Post()
  criar(@Body() corpo: unknown) {
    return this.service.criar(validarEntrada(criarSchema, corpo));
  }

  @Get(':produtoId')
  detalhar(@Param('produtoId') id: string) {
    return this.service.detalhar(id);
  }

  @Patch(':produtoId')
  atualizar(@Param('produtoId') id: string, @Body() corpo: unknown) {
    return this.service.atualizar(id, validarEntrada(atualizarSchema, corpo));
  }

  @Post(':produtoId/ativacao')
  @HttpCode(200)
  ativar(@Param('produtoId') id: string) {
    return this.service.ativar(id);
  }

  @Post(':produtoId/desativacao')
  @HttpCode(200)
  desativar(@Param('produtoId') id: string) {
    return this.service.desativar(id);
  }
}
