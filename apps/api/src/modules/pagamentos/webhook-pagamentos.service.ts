import { Injectable, Logger } from '@nestjs/common';
import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';
import { obterCorrelationIdAtual } from '../../common/context/correlation-id.context.js';

export type WebhookPagamentoEntrada = components['schemas']['WebhookPagamentoEntrada'];
type Entrada = WebhookPagamentoEntrada;
type Saida = components['schemas']['WebhookRecebidoSaida'];
type Pedido = { id: string; numero: string; status: string };
type Pagamento = { id: string; status: string; valor_centavos: string };
type Alvo = { pedido: Pedido; pagamento: Pagamento };

const OK: Saida = { recebido: true, duplicado: false };
const DUPLICADO: Saida = { recebido: true, duplicado: true };
/** Origens que o gatilho tg_pagamentos_transicao aceita para APROVADO (UC-SIS-01, fluxo Q). */
const APROVAVEIS = new Set(['PENDENTE', 'EXPIRADO', 'CANCELADO']);

/**
 * UC-SIS-01: aplica eventos PAGAMENTO_* do gateway. O chamador abre a transação
 * READ COMMITTED; o evento é deduplicado pelo UNIQUE (provedor, evento_id) na
 * mesma transação do efeito (RN-PAG-06, ADR-0008).
 */
@Injectable()
export class WebhookPagamentosService {
  private readonly logger = new Logger(WebhookPagamentosService.name);

  async processar(m: EntityManager, e: Entrada): Promise<Saida> {
    if (e.tipo === 'ESTORNO_CONCLUIDO' || e.tipo === 'ESTORNO_FALHOU')
      return this.tratarEventoEstorno(m, e);

    // Pedido antes do Pagamento: mesma ordem de travas do cancelamento e da criação.
    const [pedido] = (await m.query(
      'SELECT pd.id, pd.numero, pd.status FROM pedidos pd JOIN pagamentos pg ON pg.pedido_id = pd.id WHERE pg.referencia_externa = $1 FOR UPDATE OF pd',
      [e.referenciaExterna],
    )) as Pedido[];
    const [pagamento] = (await m.query(
      'SELECT id, status, valor_centavos FROM pagamentos WHERE referencia_externa = $1 FOR UPDATE',
      [e.referenciaExterna],
    )) as Pagamento[];
    if (!(await this.registrarEvento(m, e, pagamento?.id ?? null))) return DUPLICADO;

    if (!pagamento || !pedido) {
      this.logger.error(this.log('WEBHOOK_PAGAMENTO_NAO_ENCONTRADO', e));
      return OK;
    }
    const valorPagamento = Number(pagamento.valor_centavos); // bigint chega como texto
    if (valorPagamento !== e.valorCentavos) {
      this.logger.error(
        this.log('WEBHOOK_VALOR_DIVERGENTE', e, {
          pagamentoId: pagamento.id,
          valorEvento: e.valorCentavos,
          valorPagamento,
        }),
      );
      return OK;
    }
    if (e.tipo === 'PAGAMENTO_APROVADO') await this.aprovar(m, e, { pedido, pagamento });
    else await this.recusar(m, e, { pedido, pagamento });
    return OK;
  }

  /** Ponto de extensão da P5 (UC-SIS-03, eventos ESTORNO_*): hoje só registra o evento. */
  async tratarEventoEstorno(m: EntityManager, e: Entrada): Promise<Saida> {
    if (!(await this.registrarEvento(m, e, null))) return DUPLICADO;
    this.logger.warn(this.log('WEBHOOK_ESTORNO_PENDENTE', e));
    return OK;
  }

  /**
   * Ponto de extensão da P5 (RN-PAG-08, D-54, D-55): aprovação para Pedido já
   * Cancelado ou já Pago deve aprovar o Pagamento e pedir Estorno automático.
   */
  async tratarAprovacaoComPedidoEncerrado(_m: EntityManager, e: Entrada, alvo: Alvo) {
    this.logger.warn(this.log('WEBHOOK_APROVACAO_PEDIDO_ENCERRADO', e, this.estado(alvo)));
  }

  private async aprovar(m: EntityManager, e: Entrada, alvo: Alvo): Promise<void> {
    const { pedido, pagamento } = alvo;
    if (!APROVAVEIS.has(pagamento.status)) return this.ignorar(e, alvo);
    if (pedido.status !== 'AGUARDANDO_PAGAMENTO')
      return this.tratarAprovacaoComPedidoEncerrado(m, e, alvo);

    await m.query("UPDATE pagamentos SET status = 'APROVADO', aprovado_em = now() WHERE id = $1", [
      pagamento.id,
    ]);
    await m.query("UPDATE pedidos SET status = 'PAGO', pago_em = now() WHERE id = $1", [pedido.id]);
    await m.query(
      "INSERT INTO historico_pedido (pedido_id, status_anterior, status_novo, autor_papel) VALUES ($1, 'AGUARDANDO_PAGAMENTO', 'PAGO', 'SISTEMA')",
      [pedido.id],
    );
    await this.publicar(m, 'PEDIDO_STATUS_ALTERADO', pedido, {
      statusAnterior: 'AGUARDANDO_PAGAMENTO',
      statusNovo: 'PAGO',
      pagamentoId: pagamento.id,
    });
  }

  /** UC-SIS-01 5b: Pedido segue Aguardando Pagamento; o Cliente pode tentar de novo no prazo. */
  private async recusar(m: EntityManager, e: Entrada, alvo: Alvo): Promise<void> {
    const { pedido, pagamento } = alvo;
    if (pagamento.status !== 'PENDENTE' || pedido.status !== 'AGUARDANDO_PAGAMENTO')
      return this.ignorar(e, alvo);
    const status = e.tipo === 'PAGAMENTO_RECUSADO' ? 'RECUSADO' : 'EXPIRADO';
    // ck_pagamentos_recusa exige motivo para RECUSADO; no contrato ele é opcional.
    const padrao = status === 'RECUSADO' ? 'Pagamento recusado pelo gateway.' : null;
    const motivo = e.motivoRecusa ?? padrao;
    await m.query('UPDATE pagamentos SET status = $2, motivo_recusa = $3 WHERE id = $1', [
      pagamento.id,
      status,
      motivo,
    ]);
    // O outbox só tem PAGAMENTO_RECUSADO; a expiração notifica o Cliente pelo mesmo tipo.
    await this.publicar(m, 'PAGAMENTO_RECUSADO', pedido, {
      pagamentoId: pagamento.id,
      statusPagamento: status,
      motivoRecusa: motivo,
    });
  }

  /** RN-PAG-07: evento fora de ordem não regride o Pagamento; o evento já está gravado. */
  private ignorar(e: Entrada, alvo: Alvo): void {
    this.logger.log(this.log('WEBHOOK_EVENTO_SEM_EFEITO', e, this.estado(alvo)));
  }

  private async registrarEvento(m: EntityManager, e: Entrada, pagamentoId: string | null) {
    const linhas = (await m.query(
      'INSERT INTO webhook_eventos_processados (provedor, evento_id, tipo, pagamento_id) VALUES ($1, $2, $3, $4) ON CONFLICT (provedor, evento_id) DO NOTHING RETURNING id',
      [e.provedor, e.eventoId, e.tipo, pagamentoId],
    )) as Array<{ id: string }>;
    return linhas.length > 0;
  }

  private async publicar(m: EntityManager, tipo: string, pedido: Pedido, dados: object) {
    const payload = { pedidoId: pedido.id, numeroPedido: Number(pedido.numero), ...dados };
    await m.query(
      "INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ($1, 'PEDIDO', $2, $3::jsonb)",
      [tipo, pedido.id, JSON.stringify(payload)],
    );
  }

  private estado({ pedido, pagamento }: Alvo) {
    return {
      pedidoId: pedido.id,
      statusPedido: pedido.status,
      pagamentoId: pagamento.id,
      statusPagamento: pagamento.status,
    };
  }

  private log(evento: string, e: Entrada, extra: object = {}) {
    const { provedor, eventoId, tipo, referenciaExterna } = e;
    const correlationId = obterCorrelationIdAtual();
    return { evento, correlationId, provedor, eventoId, tipo, referenciaExterna, ...extra };
  }
}
