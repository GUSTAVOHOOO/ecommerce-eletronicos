import { Inject, Injectable, Logger } from '@nestjs/common';
import type { components } from '@loja/contrato';
import type { EntityManager } from 'typeorm';
import { obterCorrelationIdAtual } from '../../common/context/correlation-id.context.js';
import { transicionarPedido } from '../pedidos/transicao-pedido.js';
import { EstornosService } from './estornos.service.js';

export type WebhookPagamentoEntrada = components['schemas']['WebhookPagamentoEntrada'];
type Entrada = WebhookPagamentoEntrada;
type Saida = components['schemas']['WebhookRecebidoSaida'];
type Pedido = { id: string; numero: string; status: string };
type Pagamento = { id: string; status: string; valor_centavos: string };
type Alvo = { pedido: Pedido; pagamento: Pagamento };
type EstornoTravado = { id: string; pagamento_id: string; status: string; valor_centavos: string };
/** Saída do contrato e os Estornos que o controller envia ao Gateway depois do commit. */
export type ResultadoWebhook = { saida: Saida; estornos: string[] };

const OK: ResultadoWebhook = { saida: { recebido: true, duplicado: false }, estornos: [] };
const DUPLICADO: ResultadoWebhook = { saida: { recebido: true, duplicado: true }, estornos: [] };
const MOTIVO_ESTORNO_AUTOMATICO = 'Pagamento aprovado após o encerramento do Pedido (RN-PAG-08).';
/** Origens que o gatilho tg_pagamentos_transicao aceita para APROVADO (UC-SIS-01, fluxo Q). */
const APROVAVEIS = new Set(['PENDENTE', 'EXPIRADO', 'CANCELADO']);

/**
 * UC-SIS-01 e UC-SIS-03: aplica eventos PAGAMENTO_* e ESTORNO_* do gateway. O chamador abre a transação
 * READ COMMITTED; o evento é deduplicado pelo UNIQUE (provedor, evento_id) na
 * mesma transação do efeito (RN-PAG-06, ADR-0008).
 */
@Injectable()
export class WebhookPagamentosService {
  private readonly logger = new Logger(WebhookPagamentosService.name);

  constructor(@Inject(EstornosService) private readonly estornos: EstornosService) {}

  async processar(m: EntityManager, e: Entrada): Promise<ResultadoWebhook> {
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
    if (e.tipo !== 'PAGAMENTO_APROVADO') {
      await this.recusar(m, e, { pedido, pagamento });
      return OK;
    }
    const estorno = await this.aprovar(m, e, { pedido, pagamento });
    return estorno ? { ...OK, estornos: [estorno] } : OK;
  }

  /** UC-SIS-03 passos 5-6 e extensão 3a: conclusão ou falha do Estorno informada pelo Gateway (D-46). */
  async tratarEventoEstorno(m: EntityManager, e: Entrada): Promise<ResultadoWebhook> {
    // Mesma ordem de travas do resto: Pedido, Pagamento e só então o Estorno.
    const [pedido] = (await m.query(
      'SELECT pd.id, pd.numero, pd.status FROM pedidos pd JOIN pagamentos pg ON pg.pedido_id = pd.id JOIN estornos es ON es.pagamento_id = pg.id WHERE es.referencia_externa = $1 FOR UPDATE OF pd',
      [e.referenciaExterna],
    )) as Pedido[];
    const [pagamento] = (await m.query(
      'SELECT pg.id, pg.status, pg.valor_centavos FROM pagamentos pg JOIN estornos es ON es.pagamento_id = pg.id WHERE es.referencia_externa = $1 FOR UPDATE OF pg',
      [e.referenciaExterna],
    )) as Pagamento[];
    const [estorno] = (await m.query(
      'SELECT id, pagamento_id, status, valor_centavos FROM estornos WHERE referencia_externa = $1 FOR UPDATE',
      [e.referenciaExterna],
    )) as EstornoTravado[];
    if (!(await this.registrarEvento(m, e, estorno?.pagamento_id ?? null))) return DUPLICADO;

    if (!estorno || !pagamento || !pedido) {
      // Pode ser o webhook chegando antes do commit da referência pelo job; o reenvio dele cobre (D-57).
      this.logger.error(this.log('WEBHOOK_ESTORNO_NAO_ENCONTRADO', e));
      return OK;
    }
    const valorEstorno = Number(estorno.valor_centavos); // bigint chega como texto
    if (valorEstorno !== e.valorCentavos) {
      const extra = { estornoId: estorno.id, valorEvento: e.valorCentavos, valorEstorno };
      this.logger.error(this.log('WEBHOOK_VALOR_DIVERGENTE', e, extra));
      return OK;
    }
    if (e.tipo === 'ESTORNO_FALHOU') {
      // Um FALHOU atrasado não desfaz a conclusão; o painel do Administrador é do M4.
      if (estorno.status !== 'SOLICITADO') return this.ignorarEstorno(e, estorno);
      await m.query("UPDATE estornos SET status = 'FALHOU' WHERE id = $1", [estorno.id]);
      return OK;
    }
    if (estorno.status === 'CONCLUIDO') return this.ignorarEstorno(e, estorno);
    await m.query("UPDATE estornos SET status = 'CONCLUIDO', concluido_em = now() WHERE id = $1", [
      estorno.id,
    ]);
    // O gatilho só aceita APROVADO -> ESTORNADO; forçar outro estado faria o gateway reentregar sem fim.
    if (pagamento.status === 'APROVADO')
      await m.query("UPDATE pagamentos SET status = 'ESTORNADO' WHERE id = $1", [pagamento.id]);
    await this.publicar(m, 'ESTORNO_CONCLUIDO', pedido, {
      pagamentoId: pagamento.id,
      estornoId: estorno.id,
      valorCentavos: valorEstorno,
    });
    return OK;
  }

  /**
   * UC-SIS-01 6a e 6b (RN-PAG-08, D-15, D-54, D-55): o dinheiro entrou num Pedido já encerrado.
   * O Pagamento passa a APROVADO sem mudar o Pedido e o Estorno automático é gravado na mesma
   * transação; o controller o envia ao Gateway depois do commit. Devolve o id do Estorno.
   */
  async tratarAprovacaoComPedidoEncerrado(
    m: EntityManager,
    e: Entrada,
    alvo: Alvo,
  ): Promise<string | null> {
    // Fora de uq_pagamentos_aprovado: o Pedido pode já ter outro Pagamento APROVADO (D-54).
    await m.query(
      "UPDATE pagamentos SET status = 'APROVADO', aprovado_em = now(), duplicado_para_estorno = true WHERE id = $1",
      [alvo.pagamento.id],
    );
    const estorno = await this.estornos.solicitar(m, {
      pagamentoId: alvo.pagamento.id,
      motivo: MOTIVO_ESTORNO_AUTOMATICO,
      solicitadoPorId: null,
    });
    const estornoId = estorno?.id ?? null;
    this.logger.warn(
      this.log('WEBHOOK_APROVACAO_PEDIDO_ENCERRADO', e, { ...this.estado(alvo), estornoId }),
    );
    return estornoId;
  }

  private async aprovar(m: EntityManager, e: Entrada, alvo: Alvo): Promise<string | null> {
    const { pedido, pagamento } = alvo;
    if (!APROVAVEIS.has(pagamento.status)) {
      this.ignorar(e, alvo);
      return null;
    }
    if (pedido.status !== 'AGUARDANDO_PAGAMENTO')
      return this.tratarAprovacaoComPedidoEncerrado(m, e, alvo);

    await m.query("UPDATE pagamentos SET status = 'APROVADO', aprovado_em = now() WHERE id = $1", [
      pagamento.id,
    ]);
    await transicionarPedido(m, {
      pedidoId: pedido.id,
      para: 'PAGO',
      ator: { papel: 'SISTEMA', usuarioId: null },
      evento: { pagamentoId: pagamento.id },
    });
    return null;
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

  private ignorarEstorno(e: Entrada, estorno: EstornoTravado): ResultadoWebhook {
    const extra = { estornoId: estorno.id, statusEstorno: estorno.status };
    this.logger.log(this.log('WEBHOOK_EVENTO_SEM_EFEITO', e, extra));
    return OK;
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
