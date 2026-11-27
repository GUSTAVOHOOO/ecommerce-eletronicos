import { Module } from '@nestjs/common';

/**
 * Módulo de Pedidos (D-68 — checkout e criação no Marco 2; pós-venda e Avaliações no Marco 3).
 * Responsável por revisão (`revisaoHash`), criação atômica com Reserva de Estoque,
 * `Idempotency-Key`, Histórico do Pedido, cancelamento e Avaliações.
 */
@Module({})
export class PedidosModule {}
