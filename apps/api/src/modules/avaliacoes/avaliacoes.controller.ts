import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { AvaliacoesService } from './avaliacoes.service.js';

const idSchema = z.uuid();
// RN-AVA-03: nota inteira 1..5; comentário opcional, até 2.000 caracteres depois do trim.
const salvarSchema = z.strictObject({
  nota: z.number().int().min(1).max(5),
  comentario: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((c) => c || null),
});
const numero = z.string().regex(/^[1-9]\d*$/).transform(Number);
const consultaSchema = z.strictObject({
  page: numero.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER)).default(1),
  size: numero.pipe(z.number().int().min(1).max(50)).default(20),
});

@Controller()
export class AvaliacoesController {
  constructor(@Inject(AvaliacoesService) private readonly avaliacoes: AvaliacoesService) {}

  @Post('produtos/:produtoId/avaliacoes')
  @Papeis('CLIENTE')
  criar(@SessaoAtual() sessao: SessaoAutenticada, @Param('produtoId') produtoId: string, @Body() corpo: unknown) {
    return this.avaliacoes.criar(sessao.usuarioId, validarEntrada(idSchema, produtoId), validarEntrada(salvarSchema, corpo));
  }

  @Get('avaliacoes/minhas')
  @Papeis('CLIENTE')
  listarMinhas(@SessaoAtual() sessao: SessaoAutenticada, @Query() query: unknown) {
    const { page, size } = validarEntrada(consultaSchema, query);
    return this.avaliacoes.listarMinhas(sessao.usuarioId, page, size);
  }

  @Patch('avaliacoes/:avaliacaoId')
  @Papeis('CLIENTE')
  editar(@SessaoAtual() sessao: SessaoAutenticada, @Param('avaliacaoId') avaliacaoId: string, @Body() corpo: unknown) {
    return this.avaliacoes.editar(sessao.usuarioId, validarEntrada(idSchema, avaliacaoId), validarEntrada(salvarSchema, corpo));
  }
}
