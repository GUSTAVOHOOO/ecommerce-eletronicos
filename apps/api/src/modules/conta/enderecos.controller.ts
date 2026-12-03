import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { EnderecosService } from './enderecos.service.js';

const texto = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((v) => v.trim().length > 0);
const criarSchema = z.strictObject({
  apelido: texto(1, 40),
  destinatario: texto(2, 120),
  cep: z.string().regex(/^[0-9]{8}$/),
  logradouro: texto(1, 200),
  numero: texto(1, 20),
  complemento: z.string().max(100).nullable().optional(),
  bairro: texto(1, 100),
  cidade: texto(1, 100),
  uf: z.enum([
    'AC',
    'AL',
    'AP',
    'AM',
    'BA',
    'CE',
    'DF',
    'ES',
    'GO',
    'MA',
    'MT',
    'MS',
    'MG',
    'PA',
    'PB',
    'PR',
    'PE',
    'PI',
    'RJ',
    'RN',
    'RS',
    'RO',
    'RR',
    'SC',
    'SP',
    'SE',
    'TO',
  ]),
  padrao: z.boolean().optional(),
});
const atualizarSchema = criarSchema.partial().refine((v) => Object.keys(v).length > 0);
const enderecoIdSchema = z.strictObject({ enderecoId: z.uuid() });

@Controller('conta/enderecos')
@Papeis('CLIENTE')
export class EnderecosController {
  constructor(@Inject(EnderecosService) private readonly enderecos: EnderecosService) {}

  @Get()
  listar(@SessaoAtual() sessao: SessaoAutenticada) {
    return this.enderecos.listar(sessao.usuarioId);
  }

  @Post()
  criar(@SessaoAtual() sessao: SessaoAutenticada, @Body() entrada: unknown) {
    return this.enderecos.criar(sessao, validarEntrada(criarSchema, entrada));
  }

  @Patch(':enderecoId')
  atualizar(
    @SessaoAtual() sessao: SessaoAutenticada,
    @Param('enderecoId') id: string,
    @Body() entrada: unknown,
  ) {
    return this.enderecos.atualizar(
      sessao,
      validarEntrada(enderecoIdSchema, { enderecoId: id }).enderecoId,
      validarEntrada(atualizarSchema, entrada),
    );
  }

  @Delete(':enderecoId')
  @HttpCode(204)
  excluir(@SessaoAtual() sessao: SessaoAutenticada, @Param('enderecoId') id: string) {
    return this.enderecos.excluir(
      sessao,
      validarEntrada(enderecoIdSchema, { enderecoId: id }).enderecoId,
    );
  }
}
