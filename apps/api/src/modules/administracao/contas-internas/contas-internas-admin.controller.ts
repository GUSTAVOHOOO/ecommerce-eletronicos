import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { ContasInternasAdminService } from './contas-internas-admin.service.js';

const inteiro = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');
const papelInterno = z.enum(['ADMINISTRADOR', 'OPERADOR_LOGISTICO']);
const tamanho = (valor: string, min: number, max: number) => {
  const n = [...valor].length;
  return n >= min && n <= max;
};
const listaSchema = z.strictObject({
  papel: papelInterno.optional(),
  ativo: booleano.optional(),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});
/** CriarContaInternaEntrada. */
const criarSchema = z.strictObject({
  nome: z.string().refine((v) => tamanho(v, 2, 120) && v.trim().length > 0),
  email: z.email().max(254),
  papel: papelInterno,
});
/** AtualizarContaInternaEntrada: só papel e ativo, ao menos um (minProperties: 1). */
const atualizarSchema = z
  .strictObject({ papel: papelInterno.optional(), ativo: z.boolean().optional() })
  .refine((o) => Object.keys(o).length > 0, { message: 'Informe papel ou ativo.' });

@Controller('admin/contas-internas')
export class ContasInternasAdminController {
  constructor(@Inject(ContasInternasAdminService) private readonly service: ContasInternasAdminService) {}

  @Get()
  @Papeis('ADMINISTRADOR')
  listar(@Query() query: unknown) {
    return this.service.listar(validarEntrada(listaSchema, query));
  }

  @Post()
  @Papeis('ADMINISTRADOR')
  criar(@SessaoAtual() sessao: SessaoAutenticada, @Body() corpo: unknown) {
    return this.service.criar(sessao.usuarioId, validarEntrada(criarSchema, corpo));
  }

  @Patch(':usuarioId')
  @Papeis('ADMINISTRADOR')
  atualizar(@SessaoAtual() sessao: SessaoAutenticada, @Param('usuarioId') usuarioId: string, @Body() corpo: unknown) {
    return this.service.atualizar(sessao.usuarioId, usuarioId, validarEntrada(atualizarSchema, corpo));
  }

  @Post(':usuarioId/redefinicao-senha')
  @HttpCode(200)
  @Papeis('ADMINISTRADOR')
  redefinirSenha(@Param('usuarioId') usuarioId: string) {
    return this.service.redefinirSenha(usuarioId);
  }
}
