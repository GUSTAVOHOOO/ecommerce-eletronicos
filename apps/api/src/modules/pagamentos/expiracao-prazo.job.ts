import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';

/** ADR-0009: lotes de até 50, repetidos até não sobrar Pedido vencido livre. */
const LOTE = 50;
const INTERVALO_MS = 60_000;
const MOTIVO = 'Prazo de Pagamento expirado.';

type Item = { produto_id: string; quantidade: number };

/**
 * UC-SIS-02 (RN-PAG-03, D-56): cancela Pedidos com Prazo de Pagamento vencido, expira o
 * Pagamento pendente e devolve Estoque (RN-EST-04) e Cupom (RN-PRC-14) na mesma transação.
 * O `SKIP LOCKED` deixa várias instâncias rodarem juntas sem cancelar duas vezes (RNF-CON-08).
 */
@Injectable()
export class ExpiracaoPrazoJob implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private executando = false;
  private readonly logger = new Logger(ExpiracaoPrazoJob.name);

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
  ) {}

  onModuleInit() {
    if (!this.config.get('JOBS_HABILITADOS', { infer: true })) return;
    this.timer = setInterval(() => {
      void this.executar();
    }, INTERVALO_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async executar() {
    if (this.executando) return;
    this.executando = true;
    try {
      const cancelados = await this.processarLote();
      this.logger.log({ evento: 'EXPIRACAO_PRAZO_LOTE', cancelados });
    } catch (erro: unknown) {
      this.logger.error({ evento: 'EXPIRACAO_PRAZO_LOTE_FALHA', erro: mensagem(erro) });
    } finally {
      this.executando = false;
    }
  }

  /** Processa rodadas de até 50 Pedidos vencidos e devolve quantos foram cancelados. */
  async processarLote(): Promise<number> {
    // Tentados nesta chamada (cancelados, desistidos ou com falha) não voltam na próxima rodada.
    const tentados: string[] = [];
    let cancelados = 0;
    for (;;) {
      // Autocommit: o SKIP LOCKED pula os Pedidos que outra instância está cancelando agora.
      const ids = (await this.banco.query(
        `SELECT id FROM pedidos WHERE status = 'AGUARDANDO_PAGAMENTO' AND prazo_pagamento_em <= now() AND id <> ALL($1::uuid[]) ORDER BY prazo_pagamento_em, id LIMIT ${LOTE} FOR UPDATE SKIP LOCKED`,
        [[...tentados]],
      )) as Array<{ id: string }>;
      for (const { id } of ids) {
        tentados.push(id);
        try {
          const cancelou = await this.banco.transaction('READ COMMITTED', (m) =>
            this.cancelar(m, id),
          );
          if (cancelou) cancelados++;
        } catch (erro: unknown) {
          // Só a mensagem: o `detail` do PostgreSQL pode trazer a linha com dados pessoais.
          this.logger.error({ evento: 'EXPIRACAO_PRAZO_FALHA', pedidoId: id, erro: mensagem(erro) });
        }
      }
      if (ids.length < LOTE) return cancelados;
    }
  }

  private async cancelar(m: EntityManager, pedidoId: string): Promise<boolean> {
    // Revalida sob trava: um webhook de aprovação pode ter chegado depois da seleção.
    const [pedido] = (await m.query(
      `SELECT id, numero FROM pedidos WHERE id = $1 AND status = 'AGUARDANDO_PAGAMENTO' AND prazo_pagamento_em <= now() FOR UPDATE SKIP LOCKED`,
      [pedidoId],
    )) as Array<{ id: string; numero: string }>;
    if (!pedido) return false;

    // Ordem de travas: Pedido, Pagamento, Produtos (crescente) e Cupom, como criação e webhook.
    await m.query(
      `UPDATE pedidos SET status = 'CANCELADO', cancelado_em = now(), motivo_cancelamento = $2 WHERE id = $1`,
      [pedidoId, MOTIVO],
    );
    await m.query(
      `UPDATE pagamentos SET status = 'EXPIRADO' WHERE pedido_id = $1 AND status = 'PENDENTE'`,
      [pedidoId],
    );
    const itens = (await m.query(
      'SELECT produto_id, quantidade FROM itens_pedido WHERE pedido_id = $1 ORDER BY produto_id',
      [pedidoId],
    )) as Item[];
    for (const item of [...itens].sort((a, b) => (a.produto_id < b.produto_id ? -1 : 1))) {
      const [produto] = (await m.query(
        'WITH atualizados AS (UPDATE produtos SET estoque = estoque + $2 WHERE id = $1 RETURNING estoque) SELECT estoque FROM atualizados',
        [item.produto_id, item.quantidade],
      )) as Array<{ estoque: number }>;
      if (!produto) throw new Error('Produto do Pedido não encontrado.');
      await m.query(
        `INSERT INTO movimentacoes_estoque (produto_id, tipo, quantidade, estoque_resultante, motivo, pedido_id) VALUES ($1,'DEVOLUCAO',$2,$3,'Devolução por expiração do Prazo de Pagamento',$4)`,
        [item.produto_id, item.quantidade, produto.estoque, pedidoId],
      );
    }
    const [uso] = (await m.query(
      'WITH devolvidos AS (UPDATE usos_cupom SET devolvido_em = now() WHERE pedido_id = $1 AND devolvido_em IS NULL RETURNING cupom_id) SELECT cupom_id FROM devolvidos',
      [pedidoId],
    )) as Array<{ cupom_id: string }>;
    // RN-PRC-14: o uso volta a contar para o limite total; a criação incrementa os dois juntos.
    if (uso) await m.query('UPDATE cupons SET usos = usos - 1 WHERE id = $1', [uso.cupom_id]);
    await m.query(
      `INSERT INTO historico_pedido (pedido_id, status_anterior, status_novo, autor_papel, observacao) VALUES ($1, 'AGUARDANDO_PAGAMENTO', 'CANCELADO', 'SISTEMA', $2)`,
      [pedidoId, MOTIVO],
    );
    const payload = {
      pedidoId,
      numeroPedido: Number(pedido.numero),
      statusAnterior: 'AGUARDANDO_PAGAMENTO',
      statusNovo: 'CANCELADO',
    };
    await m.query(
      "INSERT INTO outbox_eventos (tipo, agregado_tipo, agregado_id, payload) VALUES ($1, 'PEDIDO', $2, $3::jsonb)",
      ['PEDIDO_STATUS_ALTERADO', pedidoId, JSON.stringify(payload)],
    );
    return true;
  }
}

function mensagem(erro: unknown): string {
  return erro instanceof Error ? erro.message : 'Erro desconhecido';
}
