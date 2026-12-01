import { Module } from '@nestjs/common';
import { CriacaoPagamentoController } from './criacao-pagamento.controller.js';
import { CriacaoPagamentoService } from './criacao-pagamento.service.js';
import { GATEWAY_PAGAMENTO } from './gateway-pagamento.js';
import { GatewayPagamentoSimulado } from './gateway-simulado.js';

/**
 * Módulo de Pagamentos e Estornos (D-68 — implementado no Marco 2; Estornos e reintento no Marco 3).
 * Responsável por interface de gateway, Gateway Simulado, webhooks HMAC-SHA256,
 * job de expiração do Prazo de Pagamento e reintento de Estornos.
 */
@Module({
  controllers: [CriacaoPagamentoController],
  providers: [
    // Instância única: o estado de retentativa do simulador (TC-PAG-04) precisa sobreviver entre requisições.
    { provide: GATEWAY_PAGAMENTO, useValue: new GatewayPagamentoSimulado() },
    CriacaoPagamentoService,
  ],
})
export class PagamentosModule {}
