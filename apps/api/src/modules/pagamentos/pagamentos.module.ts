import { Module } from '@nestjs/common';

/**
 * Módulo de Pagamentos e Estornos (D-68 — implementado no Marco 2; Estornos e reintento no Marco 3).
 * Responsável por interface de gateway, Gateway Simulado, webhooks HMAC-SHA256,
 * job de expiração do Prazo de Pagamento e reintento de Estornos.
 */
@Module({})
export class PagamentosModule {}
