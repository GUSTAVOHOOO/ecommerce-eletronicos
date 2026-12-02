import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { EnvioEstornosJob } from './envio-estornos.job.js';
import { ErroGatewayPagamento } from './gateway-pagamento.js';
import type { GatewayPagamento } from './gateway-pagamento.js';

/** `parado`: atualizado_em há mais de 2 minutos sem webhook. */
type Estorno = { id: string; status: 'SOLICITADO' | 'FALHOU' | 'CONCLUIDO'; referencia_externa: string | null; falhaGateway?: boolean; parado?: boolean };

/** Como o PostgresQueryRunner do TypeORM: UPDATE fora de CTE devolve [linhas, contagem]. */
const comoTypeorm = (sql: string, linhas: unknown[]): unknown[] => (/^\s*UPDATE\b/i.test(sql) ? [linhas, linhas.length] : linhas);
const elegivel = (e: Estorno) => e.status === 'FALHOU' || (e.status === 'SOLICITADO' && (e.referencia_externa === null || e.parado === true));

function fixture(estornos: Estorno[]) {
  const porId = new Map(estornos.map((e) => [e.id, { ...e }]));
  const selecoes: Array<{ sql: string; params: unknown[] }> = [];
  const travas: string[] = [];
  let seq = 0;

  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    selecoes.push({ sql, params });
    const excluidos = new Set(params[0] as string[]);
    return [...porId.values()].filter((e) => elegivel(e) && !excluidos.has(e.id)).map(({ id }) => ({ id }));
  });

  const transaction = jest.fn(async (_iso: string, cb: (m: EntityManager) => Promise<unknown>) => {
    // Rascunho da transação: só vale se o callback terminar sem erro (rollback).
    const rascunho = new Map<string, Partial<Estorno>>();
    const m = {
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        const atual = porId.get(params[0] as string);
        if (sql.includes('FOR UPDATE')) {
          travas.push(sql);
          if (!atual || !elegivel(atual)) return [];
          return [{ id: atual.id, pagamento_id: `pag-${atual.id}`, valor_centavos: '99907', referencia_pagamento: `pay-${atual.id}`, forma: 'PIX' }];
        }
        if (sql.startsWith('UPDATE estornos') && atual) {
          rascunho.set(atual.id, { status: 'SOLICITADO', referencia_externa: params[1] as string, parado: false });
          return comoTypeorm(sql, []);
        }
        throw new Error(`SQL inesperado: ${sql}`);
      }),
    } as unknown as EntityManager;
    const r = await cb(m);
    for (const [id, mudanca] of rascunho) Object.assign(porId.get(id) as Estorno, mudanca);
    return r;
  });

  const solicitarEstorno = jest.fn<GatewayPagamento['solicitarEstorno']>((entrada) => {
    if (porId.get(entrada.estornoId)?.falhaGateway) throw new ErroGatewayPagamento('GATEWAY_TIMEOUT');
    return { referenciaExterna: `est_sim_${++seq}` };
  });
  const gateway = { criarTentativa: jest.fn(), solicitarEstorno } as unknown as GatewayPagamento;

  let habilitado = true;
  const config = { get: (chave: string) => (chave === 'JOBS_HABILITADOS' ? habilitado : undefined) } as unknown as ConfigService<ApiEnv, true>;
  const job = new EnvioEstornosJob({ query, transaction } as unknown as DataSource, config, gateway);
  return { job, query, transaction, selecoes, travas, solicitarEstorno, porId, desligar: () => (habilitado = false) };
}

let erro: jest.SpiedFunction<Logger['error']>;
beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('EnvioEstornosJob (UC-SIS-03 3a, D-57)', () => {
  it('seleciona FALHOU e SOLICITADO sem referência com SKIP LOCKED, uma transação por Estorno', async () => {
    const f = fixture([
      { id: 'e1', status: 'FALHOU', referencia_externa: 'est_sim_velha' },
      { id: 'e2', status: 'SOLICITADO', referencia_externa: null },
      { id: 'e3', status: 'SOLICITADO', referencia_externa: 'est_sim_aceita' },
      { id: 'e4', status: 'CONCLUIDO', referencia_externa: 'est_sim_ok' },
    ]);
    await expect(f.job.processarLote()).resolves.toBe(2);
    const sql = f.selecoes[0]?.sql ?? '';
    // Parênteses externos: a exclusão dos já tentados vale também para os FALHOU.
    expect(sql).toContain(
      "WHERE (e.status = 'FALHOU' OR (e.status = 'SOLICITADO' AND (e.referencia_externa IS NULL OR e.atualizado_em < now() - interval '2 minutes'))) AND e.id <> ALL($1::uuid[])",
    );
    expect(sql).toContain('LIMIT 50 FOR UPDATE SKIP LOCKED');
    expect(f.transaction).toHaveBeenCalledTimes(2);
    expect(f.travas.every((t) => t.includes('FOR UPDATE OF e SKIP LOCKED'))).toBe(true);
  });

  it('reenvia SOLICITADO aceito há mais de 2 min sem webhook (corrida com o commit) e poupa o recente', async () => {
    const f = fixture([
      { id: 'parado', status: 'SOLICITADO', referencia_externa: 'est_sim_perdida', parado: true },
      { id: 'recente', status: 'SOLICITADO', referencia_externa: 'est_sim_aguardando' },
    ]);
    await expect(f.job.processarLote()).resolves.toBe(1);
    expect(f.solicitarEstorno).toHaveBeenCalledWith(expect.objectContaining({ estornoId: 'parado' }));
    expect(f.porId.get('parado')).toMatchObject({ status: 'SOLICITADO', referencia_externa: 'est_sim_1' });
    expect(f.porId.get('recente')).toMatchObject({ referencia_externa: 'est_sim_aguardando' });
    expect(f.travas[0]).toContain("e.atualizado_em < now() - interval '2 minutes'");
    // Referência nova renova atualizado_em: só volta a ser reenviado se o webhook sumir de novo.
    await expect(f.job.processarLote()).resolves.toBe(0);
  });

  it('reenvia FALHOU com o mesmo estorno.id e grava referência nova e SOLICITADO', async () => {
    const f = fixture([{ id: 'e1', status: 'FALHOU', referencia_externa: 'est_sim_velha' }]);
    await f.job.processarLote();
    expect(f.solicitarEstorno).toHaveBeenCalledWith({ estornoId: 'e1', referenciaPagamento: 'pay-e1', forma: 'PIX', valorCentavos: 99907 });
    expect(f.porId.get('e1')).toMatchObject({ status: 'SOLICITADO', referencia_externa: 'est_sim_1' });
  });

  it('erro do Gateway preserva o Estorno e segue para o próximo, logando só ids e código', async () => {
    const f = fixture([
      { id: 'ruim', status: 'FALHOU', referencia_externa: 'est_sim_velha', falhaGateway: true },
      { id: 'e2', status: 'SOLICITADO', referencia_externa: null },
    ]);
    await expect(f.job.processarLote()).resolves.toBe(1);
    expect(f.porId.get('ruim')).toMatchObject({ status: 'FALHOU', referencia_externa: 'est_sim_velha' });
    expect(f.porId.get('e2')).toMatchObject({ status: 'SOLICITADO', referencia_externa: 'est_sim_1' });
    expect(erro).toHaveBeenCalledWith({ evento: 'ESTORNO_ENVIO_FALHA', estornoId: 'ruim', codigo: 'GATEWAY_TIMEOUT' });
    // Sem limite de tentativas: a próxima rodada tenta de novo.
    f.porId.get('ruim')!.falhaGateway = false;
    await expect(f.job.processarLote()).resolves.toBe(1);
  });

  it('enviar(id) dispara um Estorno logo após o commit e nunca rejeita', async () => {
    const f = fixture([{ id: 'e1', status: 'SOLICITADO', referencia_externa: null }]);
    await expect(f.job.enviar('e1')).resolves.toBe(true);
    await expect(f.job.enviar('e1')).resolves.toBe(false);
    f.transaction.mockRejectedValueOnce(new Error('conexão perdida'));
    await expect(f.job.enviar('e1')).resolves.toBe(false);
    expect(erro).toHaveBeenCalledWith({ evento: 'ESTORNO_ENVIO_FALHA', estornoId: 'e1', codigo: 'conexão perdida' });
  });

  it('agenda a cada 60 s e não agenda com JOBS_HABILITADOS=false', async () => {
    jest.useFakeTimers();
    const intervalo = jest.spyOn(global, 'setInterval');
    const desligado = fixture([]);
    desligado.desligar();
    desligado.job.onModuleInit();
    expect(intervalo).not.toHaveBeenCalled();

    const f = fixture([{ id: 'e1', status: 'FALHOU', referencia_externa: 'x' }]);
    f.job.onModuleInit();
    expect(intervalo).toHaveBeenCalledWith(expect.any(Function), 60_000);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(f.solicitarEstorno).toHaveBeenCalledTimes(1);
    f.job.onModuleDestroy();
  });

  it('trava de reentrada: não inicia nova execução enquanto a anterior roda', async () => {
    jest.useFakeTimers();
    const f = fixture([]);
    let liberar: (v: Array<{ id: string }>) => void = () => undefined;
    f.query.mockImplementationOnce(() => new Promise<Array<{ id: string }>>((resolve) => (liberar = resolve)));
    f.job.onModuleInit();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(f.query).toHaveBeenCalledTimes(1);
    liberar([]);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(f.query).toHaveBeenCalledTimes(2);
    f.job.onModuleDestroy();
  });
});
