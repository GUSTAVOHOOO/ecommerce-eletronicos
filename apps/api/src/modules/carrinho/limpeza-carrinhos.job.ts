import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';

@Injectable()
export class LimpezaCarrinhosJob implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private executando = false;
  private readonly logger = new Logger(LimpezaCarrinhosJob.name);
  constructor(
    @Inject(DataSource) private readonly banco: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnv, true>,
  ) {}
  onModuleInit() {
    if (!this.config.get('JOBS_HABILITADOS', { infer: true })) return;
    void this.executar();
    this.timer = setInterval(
      () => {
        void this.executar();
      },
      24 * 60 * 60 * 1000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async executar() {
    if (this.executando) return;
    this.executando = true;
    try {
      await this.limpar();
    } catch (erro: unknown) {
      this.logger.error('Falha ao limpar carrinhos expirados', erro);
    } finally {
      this.executando = false;
    }
  }
  async limpar() {
    await this.banco.transaction(async (m) => {
      await m.query(
        `DELETE FROM carrinhos WHERE id IN (SELECT id FROM carrinhos WHERE cliente_id IS NULL AND ultimo_uso_em <= now() - interval '30 days' ORDER BY id FOR UPDATE SKIP LOCKED)`,
      );
    });
  }
}
