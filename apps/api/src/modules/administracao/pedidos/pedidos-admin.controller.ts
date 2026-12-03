import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { Papeis } from '../../../common/auth/acesso.js';
import { validarEntrada } from '../../auth/validar-entrada.js';
import { PedidosAdminService } from './pedidos-admin.service.js';

const positivo = z.string().regex(/^[1-9]\d{0,18}$/);
const inteiro = positivo.transform(Number);
const booleano = z.enum(['true', 'false']).transform((v) => v === 'true');
const instante = z.iso.datetime({ offset: true });
const listaSchema = z.strictObject({
  status: z.enum(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']).optional(),
  criadoDe: instante.optional(),
  criadoAte: instante.optional(),
  clienteBusca: z.string().max(120).trim().optional(),
  // int64: segue como texto até o `::bigint`, sem perder precisão.
  numero: positivo.refine((v) => BigInt(v) <= 9_223_372_036_854_775_807n, 'Número fora do intervalo.').optional(),
  atrasado: booleano.optional(),
  ocorrenciaAberta: booleano.optional(),
  estornoComFalha: booleano.optional(),
  page: inteiro.pipe(z.number().int().max(Number.MAX_SAFE_INTEGER / 50)).default(1),
  size: inteiro.pipe(z.number().int().min(1).max(50)).default(20),
});

@Controller('admin/pedidos')
export class PedidosAdminController {
  constructor(@Inject(PedidosAdminService) private readonly service: PedidosAdminService) {}

  /** UC-ADM-08 passos 1-2. */
  @Get()
  @Papeis('ADMINISTRADOR')
  listar(@Query() query: unknown) {
    return this.service.listar(validarEntrada(listaSchema, query));
  }

  /** UC-ADM-08 passo 3. */
  @Get(':pedidoId')
  @Papeis('ADMINISTRADOR')
  detalhar(@Param('pedidoId') pedidoId: string) {
    return this.service.detalhar(pedidoId);
  }
}
