import { Module } from '@nestjs/common';
import { PedidosModule } from '../pedidos/pedidos.module.js';
import { AcoesLogisticasController } from './acoes-logisticas.controller.js';
import { AcoesLogisticasService } from './acoes-logisticas.service.js';
import { OperacaoPedidosController } from './operacao-pedidos.controller.js';
import { OperacaoPedidosService } from './operacao-pedidos.service.js';

/**
 * Módulo de Logística (D-68 — implementado no Marco 3).
 * Responsável pela fila do Operador Logístico, separação, Ocorrências, expedição
 * com Transportadora e Código de Rastreio imutável e confirmação de entrega.
 */
@Module({
  imports: [PedidosModule],
  controllers: [OperacaoPedidosController, AcoesLogisticasController],
  providers: [OperacaoPedidosService, AcoesLogisticasService],
})
export class LogisticaModule {}
