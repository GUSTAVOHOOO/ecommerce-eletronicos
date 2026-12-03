import { Body, Controller, Get, Inject, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { FreteAdminService } from './frete-admin.service.js';

const inteiro = (min: number, max = Number.MAX_SAFE_INTEGER) => z.number().int().min(min).max(max);
const INT4 = 2_147_483_647;
const caminhoSchema = z.strictObject({ digitoCep: z.string().regex(/^[0-9]$/) });
const faixaSchema = z.strictObject({
  pesoMinGramas: inteiro(0, INT4),
  pesoMaxGramas: inteiro(1, INT4).nullable(),
  valorCentavos: inteiro(0),
});
const regiaoSchema = z.strictObject({ prazoEntregaDiasUteis: inteiro(1, 90), faixas: z.array(faixaSchema).min(1).max(50) });
const configuracoesSchema = z.strictObject({
  freteGratisAcimaDeCentavos: inteiro(1),
  maxUnidadesPorProduto: inteiro(1, 100),
  maxPedidosAguardando: inteiro(1, 50),
  parcelaMinimaCentavos: inteiro(1),
});

export type AtualizarRegiao = z.output<typeof regiaoSchema>;
export type AtualizarConfiguracoes = z.output<typeof configuracoesSchema>;

/** UC-ADM-06 passos 1 a 4: Regiões de Frete. */
@Controller('admin/frete/regioes')
@Papeis('ADMINISTRADOR')
export class FreteAdminController {
  constructor(@Inject(FreteAdminService) private readonly service: FreteAdminService) {}

  @Get()
  listar() {
    return this.service.listar();
  }

  @Put(':digitoCep')
  atualizar(@Param('digitoCep') digitoCep: string, @Body() corpo: unknown) {
    const caminho = validarEntrada(caminhoSchema, { digitoCep });
    return this.service.atualizar(caminho.digitoCep, validarEntrada(regiaoSchema, corpo));
  }
}

/** UC-ADM-06 passos 5 e 6: valores configuráveis da loja. */
@Controller('admin/configuracoes')
@Papeis('ADMINISTRADOR')
export class ConfiguracoesAdminController {
  constructor(@Inject(FreteAdminService) private readonly service: FreteAdminService) {}

  @Get()
  obter() {
    return this.service.obterConfiguracoes();
  }

  @Put()
  atualizar(@SessaoAtual() sessao: SessaoAutenticada, @Body() corpo: unknown) {
    return this.service.atualizarConfiguracoes(sessao.usuarioId, validarEntrada(configuracoesSchema, corpo));
  }
}
