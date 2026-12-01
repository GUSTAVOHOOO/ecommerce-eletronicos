import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { ConsultaPedidosService } from './consulta-pedidos.service.js';

const inteiro = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
const consultaSchema = z.strictObject({
  status: z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']).optional(),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});

@Controller('pedidos')
export class ConsultaPedidosController {
  constructor(@Inject(ConsultaPedidosService) private readonly service: ConsultaPedidosService) {}

  @Get()
  @Papeis('CLIENTE')
  listar(@SessaoAtual() sessao: SessaoAutenticada, @Query() query: unknown) {
    return this.service.listar(sessao.usuarioId, validarEntrada(consultaSchema, query));
  }

  @Get(':pedidoId')
  @Papeis('CLIENTE')
  detalhar(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.detalhar(sessao.usuarioId, pedidoId);
  }

  @Get(':pedidoId/comprovante')
  @Papeis('CLIENTE')
  comprovante(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.comprovante(sessao.usuarioId, pedidoId);
  }
}
