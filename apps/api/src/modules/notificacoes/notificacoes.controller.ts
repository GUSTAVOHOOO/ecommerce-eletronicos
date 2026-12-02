import { Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { NotificacoesService } from './notificacoes.service.js';

const inteiro = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
const consultaSchema = z.strictObject({
  apenasNaoLidas: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(false),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});

@Controller('notificacoes')
export class NotificacoesController {
  constructor(@Inject(NotificacoesService) private readonly service: NotificacoesService) {}

  @Get()
  @Papeis('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO')
  listar(@SessaoAtual() sessao: SessaoAutenticada, @Query() query: unknown) {
    return this.service.listar(sessao.usuarioId, validarEntrada(consultaSchema, query));
  }

  @Post('leitura-todas')
  @HttpCode(204)
  @Papeis('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO')
  async marcarTodas(@SessaoAtual() sessao: SessaoAutenticada): Promise<void> {
    await this.service.marcarTodasLidas(sessao.usuarioId);
  }

  @Patch(':notificacaoId/leitura')
  @Papeis('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO')
  marcarLida(@SessaoAtual() sessao: SessaoAutenticada, @Param('notificacaoId') notificacaoId: string) {
    return this.service.marcarLida(sessao.usuarioId, notificacaoId);
  }
}
