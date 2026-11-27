import { Module } from '@nestjs/common';

/**
 * Módulo de Notificações e SSE (D-68 — outbox/SSE no Marco 2; central REST no Marco 3).
 * Responsável por outbox transacional, stream SSE com `Last-Event-ID` e leitura de Notificações.
 */
@Module({})
export class NotificacoesModule {}
