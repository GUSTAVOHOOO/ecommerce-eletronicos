import { tamanhoSenhaValido } from './senha-validacao.js';
import { Publico } from '../../common/auth/acesso.js';
import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { z } from 'zod';
import { RecuperacaoSenhaService } from './recuperacao-senha.service.js';
import { validarEntrada } from './validar-entrada.js';

const solicitacaoSchema = z.strictObject({ email: z.email().max(254) });
const confirmacaoSchema = z.strictObject({
  token: z.string().min(16).max(256),
  novaSenha: z
    .string()
    .refine((senha) => tamanhoSenhaValido(senha, 8), 'Informe uma senha de 8 a 64 caracteres.'),
});

@Publico()
@Controller('auth/recuperacao-senha')
export class RecuperacaoSenhaController {
  constructor(@Inject(RecuperacaoSenhaService) private readonly recuperacao: RecuperacaoSenhaService) {}

  @Post()
  @HttpCode(202)
  solicitar(@Body() entrada: unknown): Promise<components['schemas']['MensagemSaida']> {
    return this.recuperacao.solicitar(validarEntrada(solicitacaoSchema, entrada));
  }

  @Post('confirmacao')
  @HttpCode(204)
  confirmar(@Body() entrada: unknown): Promise<void> {
    return this.recuperacao.confirmar(validarEntrada(confirmacaoSchema, entrada));
  }
}
