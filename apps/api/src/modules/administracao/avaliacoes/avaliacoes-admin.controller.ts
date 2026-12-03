import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { AvaliacoesAdminService } from './avaliacoes-admin.service.js';

const inteiro = z.string().regex(/^[1-9]\d*$/).transform(Number);
const instante = z.iso.datetime({ offset: true });
const listaSchema = z.strictObject({
  nota: inteiro.pipe(z.number().max(5)).optional(),
  produtoId: z.uuid().optional(),
  oculta: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  criadoDe: instante.optional(),
  criadoAte: instante.optional(),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});
/** OcultarAvaliacaoEntrada; o trim faz motivo só de espaços cair no mínimo (UC-ADM-10 2a). */
const ocultarSchema = z.strictObject({ motivo: z.string().trim().min(5).max(500) });

@Controller('admin/avaliacoes')
export class AvaliacoesAdminController {
  constructor(@Inject(AvaliacoesAdminService) private readonly service: AvaliacoesAdminService) {}

  /** UC-ADM-10 passo 1. */
  @Get()
  @Papeis('ADMINISTRADOR')
  async listar(@Query() query: unknown) {
    return this.service.listar(validarEntrada(listaSchema, query));
  }

  /** UC-ADM-10 passos 2-3 e 2a. */
  @Post(':avaliacaoId/ocultacao')
  @HttpCode(200)
  @Papeis('ADMINISTRADOR')
  async ocultar(@SessaoAtual() sessao: SessaoAutenticada, @Param('avaliacaoId') avaliacaoId: string, @Body() corpo: unknown) {
    return this.service.ocultar(sessao.usuarioId, avaliacaoId, validarEntrada(ocultarSchema, corpo).motivo);
  }

  /** UC-ADM-10 *a. */
  @Post(':avaliacaoId/exibicao')
  @HttpCode(200)
  @Papeis('ADMINISTRADOR')
  async exibir(@Param('avaliacaoId') avaliacaoId: string) {
    return this.service.exibir(avaliacaoId);
  }
}
