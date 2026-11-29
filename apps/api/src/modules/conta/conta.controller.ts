import { tamanhoSenhaValido } from '../auth/senha-validacao.js';
import { Body, Controller, Get, HttpCode, Inject, Patch, Put } from '@nestjs/common';
import { z } from 'zod';
import {
  Papeis,
  PermitirTrocaSenhaObrigatoria,
  SessaoAtual,
  type SessaoAutenticada,
} from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { ContaService } from './conta.service.js';

const perfilSchema = z
  .strictObject({
    nome: z
      .string()
      .min(2)
      .max(120)
      .refine((s) => s.trim().length > 0)
      .optional(),
    telefone: z
      .string()
      .regex(/^[0-9]{10,11}$/)
      .optional(),
    consentimentoMarketing: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0);
const senhaSchema = z.strictObject({
  senhaAtual: z
    .string()
    .refine((senha) => tamanhoSenhaValido(senha, 1))
    .optional(),
  novaSenha: z.string().refine((senha) => tamanhoSenhaValido(senha, 8)),
});

@Controller('conta')
@Papeis('CLIENTE', 'ADMINISTRADOR', 'OPERADOR_LOGISTICO')
export class ContaController {
  constructor(@Inject(ContaService) private readonly conta: ContaService) {}

  @Get()
  @PermitirTrocaSenhaObrigatoria()
  obter(@SessaoAtual() sessao: SessaoAutenticada) {
    return this.conta.obter(sessao);
  }

  @Patch()
  atualizar(@SessaoAtual() sessao: SessaoAutenticada, @Body() entrada: unknown) {
    return this.conta.atualizar(sessao, validarEntrada(perfilSchema, entrada));
  }

  @Put('senha')
  @HttpCode(204)
  @PermitirTrocaSenhaObrigatoria()
  alterarSenha(@SessaoAtual() sessao: SessaoAutenticada, @Body() entrada: unknown): Promise<void> {
    return this.conta.alterarSenha(sessao, validarEntrada(senhaSchema, entrada));
  }
}
