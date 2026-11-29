import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { z } from 'zod';
import { Publico } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { AvaliacoesPublicasService } from './avaliacoes-publicas.service.js';

type AvaliacoesPublicasPaginadasSaida = components['schemas']['AvaliacoesPublicasPaginadasSaida'];

const produtoIdSchema = z.uuid();
const paginaSchema = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .refine(Number.isSafeInteger);
const tamanhoSchema = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(50));
const consultaSchema = z.strictObject({
  page: paginaSchema.default(1),
  size: tamanhoSchema.default(20),
});

@Publico()
@Controller('produtos/:produtoId/avaliacoes')
export class AvaliacoesPublicasController {
  constructor(
    @Inject(AvaliacoesPublicasService)
    private readonly avaliacoes: AvaliacoesPublicasService,
  ) {}

  @Get()
  listar(
    @Param('produtoId') produtoId: string,
    @Query() query: unknown,
  ): Promise<AvaliacoesPublicasPaginadasSaida> {
    const { page, size } = validarEntrada(consultaSchema, query);
    return this.avaliacoes.listar(validarEntrada(produtoIdSchema, produtoId), page, size);
  }
}
