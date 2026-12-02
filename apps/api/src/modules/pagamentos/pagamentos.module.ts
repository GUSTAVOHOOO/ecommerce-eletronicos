import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../../config/env.js';
import { ConsultaPagamentosController } from './consulta-pagamentos.controller.js';
import { ConsultaPagamentosService } from './consulta-pagamentos.service.js';
import { CriacaoPagamentoController } from './criacao-pagamento.controller.js';
import { CriacaoPagamentoService } from './criacao-pagamento.service.js';
import { EMISSOR_WEBHOOK_SIMULADO, EmissorWebhookHttp } from './emissor-webhook-simulado.js';
import type { EmissorWebhookSimulado } from './emissor-webhook-simulado.js';
import { EnvioEstornosJob } from './envio-estornos.job.js';
import { EstornosService } from './estornos.service.js';
import { ExpiracaoPrazoJob } from './expiracao-prazo.job.js';
import { GATEWAY_PAGAMENTO } from './gateway-pagamento.js';
import { GatewayPagamentoSimulado } from './gateway-simulado.js';
import { WebhookPagamentosController } from './webhook-pagamentos.controller.js';
import { WebhookPagamentosService } from './webhook-pagamentos.service.js';

/**
 * Módulo de Pagamentos e Estornos (D-68 — implementado no Marco 2; Estornos e reintento no Marco 3).
 * Responsável por interface de gateway, Gateway Simulado, webhooks HMAC-SHA256,
 * job de expiração do Prazo de Pagamento e reintento de Estornos.
 */
@Module({
  controllers: [CriacaoPagamentoController, ConsultaPagamentosController, WebhookPagamentosController],
  providers: [
    {
      provide: EMISSOR_WEBHOOK_SIMULADO,
      inject: [ConfigService],
      useFactory: (c: ConfigService<ApiEnv, true>) =>
        new EmissorWebhookHttp({
          url: c.get('GATEWAY_SIMULADO_WEBHOOK_URL', { infer: true }),
          porta: c.get('PORT', { infer: true }),
          segredo: c.get('WEBHOOK_HMAC_SECRET', { infer: true }),
        }),
    },
    // Instância única (provider de fábrica): o estado de retentativa do simulador (TC-PAG-04) e o
    // sentinela de Estorno (TC-PAG-07) precisam sobreviver entre requisições.
    {
      provide: GATEWAY_PAGAMENTO,
      inject: [ConfigService, EMISSOR_WEBHOOK_SIMULADO],
      useFactory: (c: ConfigService<ApiEnv, true>, emissor: EmissorWebhookSimulado) =>
        new GatewayPagamentoSimulado(undefined, c.get('GATEWAY_SIMULADO_EMITIR_WEBHOOKS', { infer: true }) ? emissor : null),
    },
    EstornosService,
    EnvioEstornosJob,
    CriacaoPagamentoService,
    ConsultaPagamentosService,
    WebhookPagamentosService,
    ExpiracaoPrazoJob,
  ],
  exports: [EstornosService, EnvioEstornosJob],
})
export class PagamentosModule {}
