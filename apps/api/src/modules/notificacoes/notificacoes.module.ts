import { Module } from '@nestjs/common';
import { BarramentoEventos } from './barramento-eventos.js';
import { FluxoNotificacoesController } from './fluxo-notificacoes.controller.js';
import { FluxoNotificacoesService } from './fluxo-notificacoes.service.js';
import { NotificacoesController } from './notificacoes.controller.js';
import { NotificacoesService } from './notificacoes.service.js';
import { RelayOutboxJob } from './relay-outbox.job.js';

/**
 * Módulo de Notificações e SSE (D-68 — outbox/SSE no Marco 2; central REST no Marco 3).
 * Responsável por outbox transacional, stream SSE com `Last-Event-ID` e leitura de Notificações.
 * Usa `DataSource`: fica no `AppModule`, nunca no `AppCoreModule` (núcleo sem banco).
 */
@Module({
  controllers: [FluxoNotificacoesController, NotificacoesController],
  providers: [BarramentoEventos, RelayOutboxJob, FluxoNotificacoesService, NotificacoesService],
  exports: [BarramentoEventos],
})
export class NotificacoesModule {}
