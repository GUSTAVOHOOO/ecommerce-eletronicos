import { tamanhoSenhaValido } from './senha-validacao.js';
import { Publico, Papeis, PermitirTrocaSenhaObrigatoria } from '../../common/auth/acesso.js';
import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import type { components } from '@loja/contrato';
import { AuthService } from './auth.service.js';
import { validarEntrada } from './validar-entrada.js';

const loginSchema = z.strictObject({
  email: z.email().max(254),
  senha: z.string().refine((senha) => tamanhoSenhaValido(senha, 1)),
});
const tokenSchema = z.strictObject({ refreshToken: z.string().min(16).max(256) });

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  login(@Body() entrada: unknown): Promise<components['schemas']['SessaoSaida']> {
    return this.auth.login(validarEntrada(loginSchema, entrada));
  }

  @Publico()
  @Post('renovacao')
  @HttpCode(200)
  renovar(@Body() entrada: unknown): Promise<components['schemas']['SessaoSaida']> {
    return this.auth.renovar(validarEntrada(tokenSchema, entrada).refreshToken);
  }

  @Papeis('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO')
  @PermitirTrocaSenhaObrigatoria()
  @Post('logout')
  @HttpCode(204)
  logout(
    @Headers('authorization') autorizacao: string | undefined,
    @Body() entrada: unknown,
  ): Promise<void> {
    return this.auth.logout(autorizacao, validarEntrada(tokenSchema, entrada).refreshToken);
  }
}
