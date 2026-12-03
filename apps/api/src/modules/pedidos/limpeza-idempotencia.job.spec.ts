import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { LimpezaIdempotenciaJob } from './limpeza-idempotencia.job.js';

/** Como o PostgresQueryRunner do TypeORM: UPDATE/DELETE fora de CTE devolvem [linhas, contagem], mesmo com RETURNING. */
const comoTypeorm = (sql: string, linhas: unknown[]): unknown[] =>
  /^\s*(UPDATE|DELETE)\b/i.test(sql) ? [linhas, linhas.length] : linhas;

function fixture(lotes: number[], habilitado = true) {
  let rodada = 0;
  const sqls: string[] = [];
  const query = jest.fn(async (sql: string) => {
    sqls.push(sql);
    const n = lotes[rodada++] ?? 0;
    const linhas = Array.from({ length: n }, (_, i) => ({ id: `k-${rodada}-${i}` }));
    return comoTypeorm(sql, linhas);
  });
  const transaction = jest.fn(async (_iso: string, cb: (m: EntityManager) => Promise<unknown>) =>
    cb({ query } as unknown as EntityManager),
  );
  const config = {
    get: (chave: string) => (chave === 'JOBS_HABILITADOS' ? habilitado : undefined),
  } as unknown as ConfigService<ApiEnv, true>;
  const job = new LimpezaIdempotenciaJob({ transaction } as unknown as DataSource, config);
  return { job, query, transaction, sqls };
}

let log: jest.SpiedFunction<Logger['log']>;
let erro: jest.SpiedFunction<Logger['error']>;
beforeEach(() => {
  log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('LimpezaIdempotenciaJob (ADR-0007, RNF-CON-05, M9)', () => {
  it('remove chaves expiradas em lotes de 500 via CTE com FOR UPDATE SKIP LOCKED até esgotar', async () => {
    const f = fixture([500, 120]);
    await expect(f.job.limpar()).resolves.toBe(620);
    expect(f.transaction).toHaveBeenCalledTimes(2);
    expect(f.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
    expect(f.sqls[0]).toMatch(/^WITH \w+ AS \([\s\S]*DELETE FROM idempotency_keys[\s\S]*RETURNING id[\s\S]*\)[\s\S]*SELECT id FROM \w+$/i);
    expect(f.sqls[0]).toContain('expira_em <= now()');
    expect(f.sqls[0]).toContain('ORDER BY expira_em');
    expect(f.sqls[0]).toContain('LIMIT 500');
    expect(f.sqls[0]).toContain('FOR UPDATE SKIP LOCKED');
  });

  it('retorna 0 quando não há chaves expiradas', async () => {
    const f = fixture([0]);
    await expect(f.job.limpar()).resolves.toBe(0);
    expect(f.transaction).toHaveBeenCalledTimes(1);
  });

  it('com JOBS_HABILITADOS=false não agenda timer', () => {
    const f = fixture([], false);
    const intervalo = jest.spyOn(global, 'setInterval');
    f.job.onModuleInit();
    expect(intervalo).not.toHaveBeenCalled();
    f.job.onModuleDestroy();
  });

  it('agenda de hora em hora, evita reentrada, loga erro com segurança e limpa no destroy', async () => {
    jest.useFakeTimers();
    const f = fixture([3]);
    const intervalo = jest.spyOn(global, 'setInterval');
    f.job.onModuleInit();
    expect(intervalo).toHaveBeenCalledWith(expect.any(Function), 60 * 60 * 1000);
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(log).toHaveBeenCalledWith({ evento: 'LIMPEZA_IDEMPOTENCIA_LOTE', removidas: 3 });

    // Falha numa execução não derruba o agendamento
    f.transaction.mockRejectedValueOnce(new Error('banco indisponível'));
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(erro).toHaveBeenCalledWith({
      evento: 'LIMPEZA_IDEMPOTENCIA_FALHA',
      erro: 'banco indisponível',
    });

    // Trava de reentrada
    let liberar: (v: unknown) => void = () => undefined;
    f.transaction.mockImplementationOnce(() => new Promise((resolve) => (liberar = resolve)));
    const chamadasAntes = f.transaction.mock.calls.length;
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(f.transaction).toHaveBeenCalledTimes(chamadasAntes + 1);
    liberar(0);

    f.job.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });
});
