import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { ListaDesejosService } from './lista-desejos.service.js';

const inteiro = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
const consultaSchema = z.strictObject({
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});
const idSchema = z.uuid();
const adicionarSchema = z.strictObject({ produtoId: idSchema });

@Controller('lista-desejos')
export class ListaDesejosController {
  constructor(@Inject(ListaDesejosService) private readonly service: ListaDesejosService) {}

  @Get()
  @Papeis('CLIENTE')
  listar(@SessaoAtual() sessao: SessaoAutenticada, @Query() query: unknown) {
    return this.service.listar(sessao.usuarioId, validarEntrada(consultaSchema, query));
  }

  @Post('itens')
  @Papeis('CLIENTE')
  adicionar(@SessaoAtual() sessao: SessaoAutenticada, @Body() body: unknown) {
    return this.service.adicionar(sessao.usuarioId, validarEntrada(adicionarSchema, body).produtoId);
  }

  @Delete('itens/:produtoId')
  @HttpCode(204)
  @Papeis('CLIENTE')
  async remover(@SessaoAtual() sessao: SessaoAutenticada, @Param('produtoId') produtoId: string): Promise<void> {
    await this.service.remover(sessao.usuarioId, validarEntrada(idSchema, produtoId));
  }
}
