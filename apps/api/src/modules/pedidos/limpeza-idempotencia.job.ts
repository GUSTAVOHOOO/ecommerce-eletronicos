import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';

const LOTE = 500;
const INTERVALO_MS = 60 * 60 * 1000;

/**
 * Expurgo periódico em lotes das chaves de idempotência vencidas após 24 horas (ADR-0007, RNF-CON-05).
 * Usa `FOR UPDATE SKIP LOCKED` para múltiplas instâncias limparem sem contenção.
 */
@Injectable()
export class LimpezaIdempotenciaJob implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private executando = false;
  private readonly logger = new Logger(LimpezaIdempotenciaJob.name);

  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
  ) {}

  onModuleInit(): void {
    if (!this.config.get('JOBS_HABILITADOS', { infer: true })) return;
    this.timer = setInterval(() => {
      void this.executar();
    }, INTERVALO_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async executar(): Promise<void> {
    if (this.executando) return;
    this.executando = true;
    try {
      const removidas = await this.limpar();
      this.logger.log({ evento: 'LIMPEZA_IDEMPOTENCIA_LOTE', removidas });
    } catch (erro: unknown) {
      this.logger.error({
        evento: 'LIMPEZA_IDEMPOTENCIA_FALHA',
        erro: erro instanceof Error ? erro.message : 'Erro desconhecido',
      });
    } finally {
      this.executando = false;
    }
  }

  /** Remove chaves vencidas em lotes de até 500 até esgotar e retorna o total removido. */
  async limpar(): Promise<number> {
    let total = 0;
    for (;;) {
      const removidas = await this.banco.transaction('READ COMMITTED', async (m) => {
        const linhas = (await m.query(
          `WITH removidas AS (
            DELETE FROM idempotency_keys
            WHERE id IN (
              SELECT id FROM idempotency_keys
              WHERE expira_em <= now()
              ORDER BY expira_em, id
              LIMIT ${LOTE}
              FOR UPDATE SKIP LOCKED
            )
            RETURNING id
          ) SELECT id FROM removidas`,
        )) as Array<{ id: string }>;
        return linhas.length;
      });
      total += removidas;
      if (removidas < LOTE) return total;
    }
  }
}
