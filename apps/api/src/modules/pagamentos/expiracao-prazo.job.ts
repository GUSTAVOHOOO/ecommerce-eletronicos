import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { devolverReservas } from '../pedidos/devolucao-reservas.js';
import { transicionarPedido } from '../pedidos/transicao-pedido.js';

/** ADR-0009: lotes de até 50, repetidos até não sobrar Pedido vencido livre. */
const LOTE = 50;
const INTERVALO_MS = 60_000;
const MOTIVO = 'Prazo de Pagamento expirado.';

const SISTEMA = { papel: 'SISTEMA', usuarioId: null } as const;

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
      `SELECT id FROM pedidos WHERE id = $1 AND status = 'AGUARDANDO_PAGAMENTO' AND prazo_pagamento_em <= now() FOR UPDATE SKIP LOCKED`,
      [pedidoId],
    )) as Array<{ id: string }>;
    if (!pedido) return false;

    // Ordem de travas: Pedido, Pagamento, Produtos (crescente) e Cupom, como criação e webhook.
    await transicionarPedido(m, { pedidoId, para: 'CANCELADO', ator: SISTEMA, observacao: MOTIVO });
    await m.query(
      `UPDATE pagamentos SET status = 'EXPIRADO' WHERE pedido_id = $1 AND status = 'PENDENTE'`,
      [pedidoId],
    );
    await devolverReservas(m, pedidoId, 'Devolução por expiração do Prazo de Pagamento');
    return true;
  }
}

function mensagem(erro: unknown): string {
  return erro instanceof Error ? erro.message : 'Erro desconhecido';
}
