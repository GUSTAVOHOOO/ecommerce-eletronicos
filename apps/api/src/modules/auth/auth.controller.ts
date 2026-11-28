import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import type { components } from '@loja/contrato';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { AuthService } from './auth.service.js';

const loginSchema = z.strictObject({ email: z.email().max(254), senha: z.string().min(1).max(64) });
const tokenSchema = z.strictObject({ refreshToken: z.string().min(16).max(256) });
function validar<T>(schema: z.ZodType<T>, valor: unknown): T {
  const resultado = schema.safeParse(valor);
  if (!resultado.success) {
    throw new ProblemaException({
      status: 400,
      codigo: 'VALIDACAO_ENTRADA',
      title: 'Dados de entrada inválidos',
      detail: 'Verifique os campos informados e corrija os erros apontados.',
      erros: resultado.error.issues.map((item) => ({
        campo: item.path.join('.'),
        ponteiro: `/${item.path
          .map(String)
          .map((s) => s.replace(/~/g, '~0').replace(/\//g, '~1'))
          .join('/')}`,
        mensagem: item.message,
      })),
    });
  }
  return resultado.data;
}

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body() entrada: unknown): Promise<components['schemas']['SessaoSaida']> {
    return this.auth.login(validar(loginSchema, entrada));
  }

  @Post('renovacao')
  @HttpCode(200)
  renovar(@Body() entrada: unknown): Promise<components['schemas']['SessaoSaida']> {
    return this.auth.renovar(validar(tokenSchema, entrada).refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  logout(
    @Headers('authorization') autorizacao: string | undefined,
    @Body() entrada: unknown,
  ): Promise<void> {
    return this.auth.logout(autorizacao, validar(tokenSchema, entrada).refreshToken);
  }
}
