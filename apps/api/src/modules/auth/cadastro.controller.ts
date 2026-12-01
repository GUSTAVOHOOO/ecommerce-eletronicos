import { tamanhoSenhaValido } from './senha-validacao.js';
import { Publico, Papeis } from '../../common/auth/acesso.js';
import { Body, Controller, Headers, HttpCode, Inject, Post } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { z } from 'zod';
import { cpfValido } from './cpf.js';
import { CadastroService } from './cadastro.service.js';
import { validarEntrada } from './validar-entrada.js';

const tamanho = (valor: string, min: number, max: number) => {
  const n = [...valor].length;
  return n >= min && n <= max;
};
const cadastroSchema = z.strictObject({
  nome: z.string().refine((v) => tamanho(v, 2, 120) && v.trim().length > 0),
  cpf: z
    .string()
    .regex(/^[0-9]{11}$/)
    .refine(cpfValido),
  email: z.email().max(254),
  telefone: z.string().regex(/^[0-9]{10,11}$/),
  senha: z.string().refine((v) => tamanhoSenhaValido(v, 8)),
  consentimentoMarketing: z.boolean().default(false),
});
const verificacaoSchema = z.strictObject({ token: z.string().min(16).max(256) });

@Controller('auth')
export class CadastroController {
  constructor(@Inject(CadastroService) private readonly cadastro: CadastroService) {}

  @Publico()
  @Post('cadastro')
  @HttpCode(201)
  cadastrar(@Body() entrada: unknown): Promise<components['schemas']['SessaoSaida']> {
    return this.cadastro.cadastrar(validarEntrada(cadastroSchema, entrada));
  }

  @Publico()
  @Post('verificacao-email')
  @HttpCode(200)
  verificar(@Body() entrada: unknown): Promise<components['schemas']['MensagemSaida']> {
    return this.cadastro.verificar(validarEntrada(verificacaoSchema, entrada).token);
  }

  @Papeis('CLIENTE')
  @Post('verificacao-email/reenvio')
  @HttpCode(202)
  reenviar(
    @Headers('authorization') autorizacao: string | undefined,
  ): Promise<components['schemas']['MensagemSaida']> {
    return this.cadastro.reenviar(autorizacao);
  }
}
