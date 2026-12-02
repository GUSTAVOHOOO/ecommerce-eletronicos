import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { PromocoesAdminService } from './promocoes-admin.service.js';

const inteiro = z.string().regex(/^[1-9]\d*$/).transform(Number);
const listaSchema = z.strictObject({
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});
const instante = z.iso.datetime({ offset: true });
const criarSchema = z.strictObject({ precoPromocionalCentavos: z.number().int().min(1), inicioEm: instante, fimEm: instante });

export type CriarPromocao = z.output<typeof criarSchema>;
export type FiltroPromocoes = z.output<typeof listaSchema>;

/** UC-ADM-04: Promoções no painel. */
@Controller('admin')
@Papeis('ADMINISTRADOR')
export class PromocoesAdminController {
  constructor(@Inject(PromocoesAdminService) private readonly service: PromocoesAdminService) {}

  @Get('produtos/:produtoId/promocoes')
  listar(@Param('produtoId') produtoId: string, @Query() query: unknown) {
    return this.service.listar(produtoId, validarEntrada(listaSchema, query));
  }

  @Post('produtos/:produtoId/promocoes')
  criar(@SessaoAtual() sessao: SessaoAutenticada, @Param('produtoId') produtoId: string, @Body() corpo: unknown) {
    return this.service.criar(sessao.usuarioId, produtoId, validarEntrada(criarSchema, corpo));
  }

  @Post('promocoes/:promocaoId/encerramento')
  @HttpCode(200)
  encerrar(@Param('promocaoId') promocaoId: string) {
    return this.service.encerrar(promocaoId);
  }

  @Delete('promocoes/:promocaoId')
  @HttpCode(204)
  excluir(@Param('promocaoId') promocaoId: string) {
    return this.service.excluir(promocaoId);
  }
}
