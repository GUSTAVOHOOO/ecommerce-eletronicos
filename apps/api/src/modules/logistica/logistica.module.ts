import { Module } from '@nestjs/common';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { OperacaoPedidosController } from './operacao-pedidos.controller.js';
import { OperacaoPedidosService } from './operacao-pedidos.service.js';

/**
 * Módulo de Logística (D-68 — implementado no Marco 3).
 * Responsável pela fila do Operador Logístico, separação, Ocorrências, expedição
 * com Transportadora e Código de Rastreio imutável e confirmação de entrega.
 */
@Module({
  imports: [PedidosModule],
  controllers: [OperacaoPedidosController],
  providers: [OperacaoPedidosService],
})
export class LogisticaModule {}
