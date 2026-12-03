import { Module } from '@nestjs/common';
import { PagamentosModule } from '../pagamentos/pagamentos.module.js';
import { AdminCancelamentoPedidoController } from './admin-cancelamento-pedido.controller.js';
import { CancelamentoPedidoController } from './cancelamento-pedido.controller.js';
import { CancelamentoPedidoService } from './cancelamento-pedido.service.js';
import { ConsultaPedidosController } from './consulta-pedidos.controller.js';
import { ConsultaPedidosService } from './consulta-pedidos.service.js';
import { CriacaoPedidoController } from './criacao-pedido.controller.js';
import { CriacaoPedidoService } from './criacao-pedido.service.js';
import { LimpezaIdempotenciaJob } from './limpeza-idempotencia.job.js';
import { RevisaoPedidoController } from './revisao-pedido.controller.js';
import { RevisaoPedidoService } from './revisao-pedido.service.js';

/**
 * Módulo de Pedidos (D-68 — checkout e criação no Marco 2; pós-venda e Avaliações no Marco 3).
 * Responsável por revisão (`revisaoHash`), criação atômica com Reserva de Estoque,
 * `Idempotency-Key`, Histórico do Pedido, cancelamento e Avaliações.
 */
@Module({
  imports: [PagamentosModule],
  controllers: [
    RevisaoPedidoController,
    ConsultaPedidosController,
    CriacaoPedidoController,
    CancelamentoPedidoController,
    AdminCancelamentoPedidoController,
  ],
  providers: [
    RevisaoPedidoService,
    ConsultaPedidosService,
    CriacaoPedidoService,
    CancelamentoPedidoService,
    LimpezaIdempotenciaJob,
  ],
  exports: [ConsultaPedidosService],
})
export class PedidosModule {}
