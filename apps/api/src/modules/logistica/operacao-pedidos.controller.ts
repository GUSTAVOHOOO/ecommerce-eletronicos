import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { OperacaoPedidosService } from './operacao-pedidos.service.js';

const inteiro = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');
const filaSchema = z.strictObject({
  status: z.enum(['PAGO', 'EM_SEPARACAO', 'ENVIADO']).optional(),
  atrasado: booleano.optional(),
  ocorrenciaAberta: booleano.optional(),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});

@Controller('operacao/pedidos')
export class OperacaoPedidosController {
  constructor(@Inject(OperacaoPedidosService) private readonly service: OperacaoPedidosService) {}

  @Get()
  @Papeis('OPERADOR_LOGISTICO')
  listar(@Query() query: unknown) {
    return this.service.listar(validarEntrada(filaSchema, query));
  }

  @Get(':pedidoId')
  @Papeis('OPERADOR_LOGISTICO')
  detalhar(@Param('pedidoId') pedidoId: string) {
    return this.service.detalhar(pedidoId);
  }
}
