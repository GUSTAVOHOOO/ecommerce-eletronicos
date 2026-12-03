import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { EstoqueAdminService } from './estoque-admin.service.js';

const inteiro = z.string().regex(/^[1-9]\d*$/).transform(Number);
const listaSchema = z.strictObject({
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});
// `integer` do banco: fora dele o UPDATE estouraria em 500.
const quantidade = z.number().int().min(-2147483647).max(2147483647).refine((q) => q !== 0, 'A quantidade precisa ser diferente de zero.');
const registrarSchema = z
  .strictObject({ tipo: z.enum(['ENTRADA', 'AJUSTE']), quantidade, motivo: z.string().trim().min(3).max(500) })
  .refine((e) => e.tipo !== 'ENTRADA' || e.quantidade > 0, { path: ['quantidade'], message: 'A entrada precisa de quantidade positiva.' });

export type RegistrarMovimentacao = z.output<typeof registrarSchema>;
export type FiltroMovimentacoes = z.output<typeof listaSchema>;

/** UC-ADM-03: Estoque e Movimentações no painel. */
@Controller('admin/produtos/:produtoId/movimentacoes-estoque')
@Papeis('ADMINISTRADOR')
export class EstoqueAdminController {
  constructor(@Inject(EstoqueAdminService) private readonly service: EstoqueAdminService) {}

  @Get()
  listar(@Param('produtoId') produtoId: string, @Query() query: unknown) {
    return this.service.listar(produtoId, validarEntrada(listaSchema, query));
  }

  @Post()
  registrar(@SessaoAtual() sessao: SessaoAutenticada, @Param('produtoId') produtoId: string, @Body() corpo: unknown) {
    return this.service.registrar(sessao.usuarioId, produtoId, validarEntrada(registrarSchema, corpo));
  }
}
