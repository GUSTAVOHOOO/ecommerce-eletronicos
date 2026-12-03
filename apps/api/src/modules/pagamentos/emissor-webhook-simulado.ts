import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { assinarWebhook } from '../../common/webhook/hmac-webhook.js';

/** `estornoId` serve só ao log; o corpo segue o WebhookPagamentoEntrada do contrato. */
export interface EventoWebhookSimulado {
  estornoId: string;
  tipo: 'ESTORNO_CONCLUIDO' | 'ESTORNO_FALHOU';
  referenciaExterna: string;
  valorCentavos: number;
}

/** Porta de saída do Gateway Simulado para os webhooks de Estorno; nunca rejeita. */
export interface EmissorWebhookSimulado {
  emitir(evento: EventoWebhookSimulado): Promise<void>;
}

export const EMISSOR_WEBHOOK_SIMULADO = Symbol('EMISSOR_WEBHOOK_SIMULADO');

export type EnviarWebhook = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Assina como o gateway real (ADR-0008) e entrega em `POST /v1/webhooks/pagamentos`.
 * Falha de entrega só gera log: o job de envio de Estornos cobre o reenvio (D-57).
 */
export class EmissorWebhookHttp implements EmissorWebhookSimulado {
  private readonly logger = new Logger('EmissorWebhookSimulado');
  private readonly url: string;

  constructor(
    private readonly opcoes: { url?: string; porta: number; segredo: string },
    private readonly enviar: EnviarWebhook = fetch,
  ) {
    this.url = opcoes.url ?? `http://127.0.0.1:${opcoes.porta}/v1/webhooks/pagamentos`;
  }

  async emitir({ estornoId, tipo, referenciaExterna, valorCentavos }: EventoWebhookSimulado): Promise<void> {
    const eventoId = `evt_sim_${randomUUID()}`;
    const corpo = JSON.stringify({ provedor: 'simulador', eventoId, tipo, referenciaExterna, valorCentavos, ocorridoEm: new Date().toISOString() });
    const { timestamp, signature } = assinarWebhook(corpo, this.opcoes.segredo);
    let codigo: string;
    try {
      const resposta = await this.enviar(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Webhook-Timestamp': timestamp, 'X-Webhook-Signature': signature },
        body: corpo,
        signal: AbortSignal.timeout(5000),
      });
      if (resposta.ok) return;
      codigo = String(resposta.status);
    } catch (erro: unknown) {
      codigo = erro instanceof Error ? erro.message : 'Erro desconhecido';
    }
    this.logger.warn({ evento: 'GATEWAY_SIMULADO_WEBHOOK_FALHA', estornoId, tipo, codigo });
  }
}
