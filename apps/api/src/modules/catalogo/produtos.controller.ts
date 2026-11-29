import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import type { components } from '@loja/contrato';
import { Publico } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { ProdutosService } from './produtos.service.js';

const inteiro = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(min).max(max));
const buscaSchema = z
  .object({
    busca: z.string().max(200).optional(),
    categoriaId: z.uuid().optional(),
    marca: z.string().max(80).optional(),
    precoMinCentavos: inteiro(0).optional(),
    precoMaxCentavos: inteiro(0).optional(),
    notaMinima: z
      .string()
      .regex(/^(?:\d+)(?:\.\d+)?$/)
      .transform(Number)
      .pipe(z.number().min(1).max(5))
      .optional(),
    emEstoque: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    ordenacao: z
      .enum(['RELEVANCIA', 'MENOR_PRECO', 'MAIOR_PRECO', 'MAIS_BEM_AVALIADOS', 'NOVIDADES'])
      .default('RELEVANCIA'),
    page: inteiro(1).default(1),
    size: inteiro(1, 50).default(20),
  })
  .strict();
const comparacaoSchema = z
  .object({
    ids: z
      .string()
      .transform((v) => v.split(','))
      .pipe(z.array(z.uuid()).min(2).max(4))
      .refine(
        (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
        'IDs devem ser distintos',
      ),
  })
  .strict();
export type BuscaProdutos = z.output<typeof buscaSchema>;

@Publico()
@Controller('produtos')
export class ProdutosController {
  constructor(@Inject(ProdutosService) private readonly produtos: ProdutosService) {}

  @Get()
  buscar(@Query() query: unknown): Promise<components['schemas']['BuscaProdutosSaida']> {
    return this.produtos.buscar(validarEntrada(buscaSchema, query));
  }

  @Get('comparacao')
  comparar(@Query() query: unknown): Promise<components['schemas']['ComparacaoProdutosSaida']> {
    return this.produtos.comparar(validarEntrada(comparacaoSchema, query).ids);
  }

  @Get(':slug')
  detalhar(@Param('slug') slug: string): Promise<components['schemas']['ProdutoDetalheSaida']> {
    return this.produtos.detalhar(slug);
  }
}
