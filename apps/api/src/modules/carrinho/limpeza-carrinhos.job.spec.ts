import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { LimpezaCarrinhosJob } from './limpeza-carrinhos.job.js';

function fixture(habilitado: boolean) {
  const query = jest.fn(async (_sql: string) => []);
  const transaction = jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
    cb({ query } as unknown as EntityManager),
  );
  const config = {
    get: (chave: string) => (chave === 'JOBS_HABILITADOS' ? habilitado : undefined),
  } as unknown as ConfigService<ApiEnv, true>;
  const job = new LimpezaCarrinhosJob({ transaction } as unknown as DataSource, config);
  return { job, query, transaction };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('LimpezaCarrinhosJob (M10)', () => {
  it('com JOBS_HABILITADOS=false não executa nem agenda no onModuleInit', () => {
    const f = fixture(false);
    const intervalo = jest.spyOn(global, 'setInterval');
    f.job.onModuleInit();
    expect(intervalo).not.toHaveBeenCalled();
    expect(f.transaction).not.toHaveBeenCalled();
    f.job.onModuleDestroy();
  });

  it('com JOBS_HABILITADOS=true executa, agenda diariamente com unref e limpa timer no destroy', async () => {
    jest.useFakeTimers();
    const f = fixture(true);
    const intervalo = jest.spyOn(global, 'setInterval');
    f.job.onModuleInit();
    expect(intervalo).toHaveBeenCalledWith(expect.any(Function), 24 * 60 * 60 * 1000);
    await Promise.resolve();
    expect(f.transaction).toHaveBeenCalledTimes(1);
    expect(f.query.mock.calls[0]?.[0]).toContain("ultimo_uso_em <= now() - interval '30 days'");
    expect(f.query.mock.calls[0]?.[0]).toContain('FOR UPDATE SKIP LOCKED');

    await jest.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(f.transaction).toHaveBeenCalledTimes(2);

    f.job.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });
});
