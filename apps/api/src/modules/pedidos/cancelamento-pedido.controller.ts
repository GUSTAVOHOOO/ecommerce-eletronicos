import { Controller, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { CancelamentoPedidoService } from './cancelamento-pedido.service.js';

@Controller('pedidos')
export class CancelamentoPedidoController {
  constructor(@Inject(CancelamentoPedidoService) private readonly service: CancelamentoPedidoService) {}

  /** UC-COM-06: só o Cliente; o Operador Logístico recebe 403 no guard (RN-CAN-04). */
  @Post(':pedidoId/cancelamento')
  @HttpCode(200)
  @Papeis('CLIENTE')
  cancelar(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string) {
    return this.service.cancelarPeloCliente(sessao.usuarioId, pedidoId);
  }
}
