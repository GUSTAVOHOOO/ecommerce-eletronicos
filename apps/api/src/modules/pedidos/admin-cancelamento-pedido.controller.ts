import { Body, Controller, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { Papeis, SessaoAtual, type SessaoAutenticada } from '../../common/auth/acesso.js';
import { validarEntrada } from '../auth/validar-entrada.js';
import { CancelamentoPedidoService } from './cancelamento-pedido.service.js';

/** AdminCancelarPedidoEntrada; o trim faz motivo só de espaços cair no mínimo (RN-CAN-02, UC-ADM-08 4b). */
const entradaSchema = z.strictObject({ motivo: z.string().trim().min(5).max(500) });

@Controller('admin/pedidos')
export class AdminCancelamentoPedidoController {
  constructor(@Inject(CancelamentoPedidoService) private readonly service: CancelamentoPedidoService) {}

  /** UC-ADM-08 passos 4-5. */
  @Post(':pedidoId/cancelamento')
  @HttpCode(200)
  @Papeis('ADMINISTRADOR')
  async cancelar(@SessaoAtual() sessao: SessaoAutenticada, @Param('pedidoId') pedidoId: string, @Body() corpo: unknown) {
    const { motivo } = validarEntrada(entradaSchema, corpo);
    return this.service.cancelarPeloAdmin(sessao.usuarioId, pedidoId, motivo);
  }
}
