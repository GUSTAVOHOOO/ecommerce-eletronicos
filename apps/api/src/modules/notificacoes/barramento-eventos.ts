import { Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { Subject } from 'rxjs';

type EventoSseSaida = components['schemas']['EventoSseSaida'];

/** Parte de `EventoSseSaida` que muda por destinatário (cada um tem a sua Notificação). */
export interface DestinatarioEvento extends Pick<EventoSseSaida, 'titulo' | 'texto'> {
  usuarioId: string;
  notificacaoId: string | null;
}

/** Evento publicado pelo relay depois do COMMIT; o SSE filtra por `destinatarios[].usuarioId`. */
export interface EventoPublicado extends Omit<EventoSseSaida, 'titulo' | 'texto' | 'notificacaoId'> {
  destinatarios: DestinatarioEvento[];
}

/** Barramento em memória entre o relay do outbox e o fluxo SSE (uma instância da API, D-43). */
@Injectable()
export class BarramentoEventos {
  private readonly sujeito = new Subject<EventoPublicado>();
  readonly eventos$ = this.sujeito.asObservable();

  publicar(evento: EventoPublicado): void {
    this.sujeito.next(evento);
  }
}
