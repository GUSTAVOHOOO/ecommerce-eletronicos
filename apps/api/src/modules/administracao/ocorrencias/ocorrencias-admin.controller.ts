import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { OcorrenciasAdminService } from './ocorrencias-admin.service.js';

const inteiro = z.string().regex(/^[1-9]\d*$/).transform(Number);
const listaSchema = z.strictObject({
  status: z.enum(['ABERTA', 'RESOLVIDA']).optional(),
  tipo: z.enum(['ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO']).optional(),
  pedidoId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).optional(),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});
/** ResolverOcorrenciaEntrada; o trim faz observação só de espaços cair no mínimo, como no adminCancelarPedido. */
const resolverSchema = z.strictObject({
  resolucao: z.enum(['SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO']),
  observacao: z.string().trim().min(5).max(500),
});

@Controller('admin/ocorrencias')
export class OcorrenciasAdminController {
  constructor(@Inject(OcorrenciasAdminService) private readonly service: OcorrenciasAdminService) {}

  /** UC-ADM-09 passo 1. */
  @Get()
  @Papeis('ADMINISTRADOR')
  async listar(@Query() query: unknown) {
    return this.service.listar(validarEntrada(listaSchema, query));
  }

  /** UC-ADM-09 passo 2. */
  @Get(':ocorrenciaId')
  @Papeis('ADMINISTRADOR')
  async detalhar(@Param('ocorrenciaId') ocorrenciaId: string) {
    return this.service.detalhar(ocorrenciaId);
  }

  /** UC-ADM-09 passos 3-4, 3a e 4a. */
  @Post(':ocorrenciaId/resolucao')
  @HttpCode(200)
  @Papeis('ADMINISTRADOR')
  async resolver(@SessaoAtual() sessao: SessaoAutenticada, @Param('ocorrenciaId') ocorrenciaId: string, @Body() corpo: unknown) {
    return this.service.resolver(sessao.usuarioId, ocorrenciaId, validarEntrada(resolverSchema, corpo));
  }
}
