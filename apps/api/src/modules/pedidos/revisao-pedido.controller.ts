import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { LimiteTaxa } from '../../common/rate-limit/limite-taxa.decorator.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { RevisaoPedidoService } from './revisao-pedido.service.js';

export const revisaoPedidoSchema = z.strictObject({
  enderecoEntregaId: z.uuid(),
  formaPagamento: z.enum(['PIX', 'CARTAO_CREDITO', 'BOLETO']),
  parcelas: z.number().int().min(1).max(12).default(1),
  cupomCodigo: z.string().min(1).max(50).optional(),
});
export type RevisaoPedidoEntrada = z.output<typeof revisaoPedidoSchema>;

@Controller('pedidos')
export class RevisaoPedidoController {
  constructor(@Inject(RevisaoPedidoService) private readonly service: RevisaoPedidoService) {}

  @Post('revisao')
  @HttpCode(200)
  @Papeis('CLIENTE')
  @LimiteTaxa('CUPOM_BODY')
  revisar(@SessaoAtual() sessao: SessaoAutenticada, @Body() body: unknown) {
    return this.service.revisar(sessao.usuarioId, validarEntrada(revisaoPedidoSchema, body));
  }
}
