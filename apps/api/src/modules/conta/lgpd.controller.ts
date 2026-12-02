import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { tamanhoSenhaValido } from '../auth/senha-validacao.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { LgpdService } from './lgpd.service.js';

const senhaAtual = z.string().refine((senha) => tamanhoSenhaValido(senha, 1));
const exportacaoSchema = z.strictObject({ senhaAtual });
const exclusaoSchema = z.strictObject({ senhaAtual, confirmacao: z.literal(true) });

/** LGPD do Cliente (UC-CON-08, UC-CON-09): só o papel Cliente (x-papeis do contrato). */
@Controller('conta')
@Papeis('CLIENTE')
export class LgpdController {
  constructor(@Inject(LgpdService) private readonly lgpd: LgpdService) {}

  @Post('exportacao')
  @HttpCode(200)
  exportar(@SessaoAtual() sessao: SessaoAutenticada, @Body() entrada: unknown) {
    return this.lgpd.exportar(sessao, validarEntrada(exportacaoSchema, entrada).senhaAtual);
  }

  @Post('exclusao')
  @HttpCode(204)
  async excluir(@SessaoAtual() sessao: SessaoAutenticada, @Body() entrada: unknown): Promise<void> {
    await this.lgpd.excluir(sessao, validarEntrada(exclusaoSchema, entrada).senhaAtual);
  }
}
