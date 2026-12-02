import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { BarramentoEventos, type EventoPublicado } from './barramento-eventos.js';
import { MAX_TENTATIVAS_OUTBOX, RelayOutboxJob } from './relay-outbox.job.js';

const linha = (id: string, sequencia: string, statusNovo = 'PAGO') => ({
  id,
  sequencia,
  tipo: 'PEDIDO_STATUS_ALTERADO',
  agregado_tipo: 'PEDIDO',
  agregado_id: `pedido-${id}`,
  payload: { pedidoId: `pedido-${id}`, numeroPedido: 7, statusNovo },
  tentativas: 0,
  criado_em: new Date('2026-11-30T12:00:00Z'),
});

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
});
afterEach(() => {
  jest.restoreAllMocks();
});

function fixture(opcoes: { eventos?: unknown[]; falharEvento?: string; conflito?: boolean; commitFalha?: boolean; jobs?: boolean } = {}) {
  const sqls: Array<{ sql: string; params: unknown[] }> = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    sqls.push({ sql, params });
    // Fake fiel ao filtro `tentativas < $1` do SELECT de pendentes.
    if (sql.includes('SKIP LOCKED') && sql.startsWith('SELECT'))
      return ((opcoes.eventos ?? []) as Array<{ tentativas: number }>).filter((e) => e.tentativas < Number(params[0]));
    if (sql.startsWith('INSERT INTO notificacoes')) {
      if (params[0] === opcoes.falharEvento) throw new Error('falha simulada ao inserir');
      if (opcoes.conflito) return [];
      return [{ id: `not-${String(params[0])}-${String(params[1])}`, usuarioId: `u-${String(params[1])}` }];
    }
    return [];
  });
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_iso: string, cb: (m: EntityManager) => Promise<unknown>) => {
    const resultado = await cb(manager);
    if (opcoes.commitFalha) throw new Error('COMMIT falhou');
    return resultado;
  });
  const barramento = new BarramentoEventos();
  const publicados: EventoPublicado[] = [];
  barramento.eventos$.subscribe((e) => publicados.push(e));
  const config = { get: () => opcoes.jobs ?? false } as unknown as ConfigService<ApiEnv, true>;
  const job = new RelayOutboxJob({ transaction } as unknown as DataSource, barramento, config);
  return { job, sqls, transaction, publicados };
}

describe('relay do outbox (UC-SIS-04, ADR-0008, D-60)', () => {
  it('lê até 50 pendentes em ordem com FOR UPDATE SKIP LOCKED', async () => {
    const f = fixture();
    await expect(f.job.processarLote()).resolves.toBe(0);
    expect(f.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
    expect(f.sqls[0]?.sql).toMatch(
      /WHERE publicado_em IS NULL AND tentativas < \$1 ORDER BY sequencia LIMIT 50 FOR UPDATE SKIP LOCKED/,
    );
  });

  it('Pedido Pago gera Notificação do Cliente e dos Operadores, idempotente por ON CONFLICT, e marca publicado', async () => {
    const f = fixture({ eventos: [linha('e1', '10')] });
    await expect(f.job.processarLote()).resolves.toBe(1);
    const inserts = f.sqls.filter((s) => s.sql.startsWith('INSERT INTO notificacoes'));
    expect(inserts).toHaveLength(2);
    for (const i of inserts) expect(i.sql).toContain('ON CONFLICT (evento_id, usuario_id) DO NOTHING');
    expect(inserts[0]?.sql).toContain('FROM pedidos');
    expect(inserts[1]?.sql).toMatch(/papel = .*AND u\.ativo/);
    expect(inserts[1]?.params).toContain('OPERADOR_LOGISTICO');
    const marcar = f.sqls.find((s) => s.sql.includes('SET publicado_em = now()'));
    expect(marcar?.params).toEqual(['e1']);
  });

  it('conflito (RETURNING vazio) ainda marca o evento publicado sem notificacaoId', async () => {
    const f = fixture({ eventos: [linha('e1', '10', 'ENVIADO')], conflito: true });
    await expect(f.job.processarLote()).resolves.toBe(1);
    expect(f.sqls.some((s) => s.sql.includes('SET publicado_em = now()'))).toBe(true);
    expect(f.publicados[0]?.destinatarios).toEqual([]);
  });

  it('falha num evento não derruba o lote: SAVEPOINT, tentativas e ultimo_erro', async () => {
    const f = fixture({ eventos: [linha('e1', '1'), linha('e2', '2'), linha('e3', '3')], falharEvento: 'e2' });
    await expect(f.job.processarLote()).resolves.toBe(2);
    const sql = f.sqls.map((s) => s.sql);
    const rollback = sql.indexOf('ROLLBACK TO SAVEPOINT relay_evento');
    expect(rollback).toBeGreaterThan(-1);
    const falha = f.sqls.findIndex((s) => s.sql.includes('tentativas = tentativas + 1'));
    expect(falha).toBeGreaterThan(rollback);
    expect(f.sqls[falha]?.params).toEqual(['e2', 'falha simulada ao inserir']);
    const marcados = f.sqls.filter((s) => s.sql.includes('SET publicado_em = now()')).map((s) => s.params[0]);
    expect(marcados).toEqual(['e1', 'e3']);
    expect(f.publicados.map((p) => p.sequencia)).toEqual([1, 3]);
  });

  it('publica no barramento só depois do COMMIT, com os dados de EventoSseSaida por destinatário', async () => {
    const f = fixture({ eventos: [linha('e1', '10')] });
    await f.job.processarLote();
    expect(f.publicados).toHaveLength(1);
    const [evento] = f.publicados;
    expect(evento).toMatchObject({
      sequencia: 10,
      tipo: 'PEDIDO_STATUS_ALTERADO',
      pedidoId: 'pedido-e1',
      numeroPedido: 7,
      statusNovo: 'PAGO',
      produtoId: null,
      ocorrenciaId: null,
      criadoEm: '2026-11-30T12:00:00.000Z',
    });
    expect(evento?.destinatarios).toEqual([
      expect.objectContaining({ usuarioId: 'u-STATUS_PEDIDO', notificacaoId: 'not-e1-STATUS_PEDIDO' }),
      expect.objectContaining({ usuarioId: 'u-PEDIDO_PAGO', notificacaoId: 'not-e1-PEDIDO_PAGO' }),
    ]);
  });

  it('nada é publicado se a transação falhar', async () => {
    const f = fixture({ eventos: [linha('e1', '10')], commitFalha: true });
    await expect(f.job.processarLote()).rejects.toThrow('COMMIT falhou');
    expect(f.publicados).toEqual([]);
  });

  it('eventos no teto de tentativas não são selecionados e os válidos depois deles seguem (RNF-DES-04)', async () => {
    const teto = { ...linha('e1', '1'), tentativas: MAX_TENTATIVAS_OUTBOX };
    const f = fixture({ eventos: [teto, linha('e2', '2'), linha('e3', '3')] });
    await expect(f.job.processarLote()).resolves.toBe(2);
    expect(MAX_TENTATIVAS_OUTBOX).toBe(10);
    expect(f.sqls[0]?.sql).toContain('WHERE publicado_em IS NULL AND tentativas < $1 ORDER BY sequencia');
    expect(f.sqls[0]?.params).toEqual([MAX_TENTATIVAS_OUTBOX]);
    expect(f.sqls.filter((s) => s.params.includes('e1'))).toEqual([]);
    expect(f.publicados.map((p) => p.sequencia)).toEqual([2, 3]);
  });

  it('o evento que chega ao teto gera um único log de erro, sem payload, e não é publicado', async () => {
    const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const quase = { ...linha('e1', '4'), tentativas: MAX_TENTATIVAS_OUTBOX - 1 };
    const f = fixture({ eventos: [quase, { ...linha('e2', '5'), tentativas: 3 }, linha('e3', '6')], falharEvento: 'e1' });
    await f.job.processarLote();
    expect(erro).toHaveBeenCalledTimes(1);
    expect(erro).toHaveBeenCalledWith({
      evento: 'RELAY_OUTBOX_TETO',
      eventoId: 'e1',
      sequencia: '4',
      tipo: 'PEDIDO_STATUS_ALTERADO',
      tentativas: MAX_TENTATIVAS_OUTBOX,
    });
    const marcados = f.sqls.filter((s) => s.sql.includes('SET publicado_em = now()')).map((s) => s.params[0]);
    expect(marcados).toEqual(['e2', 'e3']);
  });

  it('falha abaixo do teto não gera log de erro', async () => {
    const erro = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const f = fixture({ eventos: [{ ...linha('e1', '1'), tentativas: 2 }], falharEvento: 'e1' });
    await f.job.processarLote();
    expect(erro).not.toHaveBeenCalled();
  });

  it('Ocorrência aberta notifica todos os Administradores ativos com ocorrencia_id e pedido_id (RN-NOT-03)', async () => {
    const ocorrencia = {
      ...linha('e9', '5'),
      tipo: 'OCORRENCIA_ABERTA',
      agregado_tipo: 'OCORRENCIA',
      agregado_id: 'oc-1',
      payload: { pedidoId: 'pedido-e9', numeroPedido: 7, ocorrenciaId: 'oc-1', tipo: 'AVARIA' },
    };
    const f = fixture({ eventos: [ocorrencia] });
    await expect(f.job.processarLote()).resolves.toBe(1);
    const inserts = f.sqls.filter((s) => s.sql.startsWith('INSERT INTO notificacoes'));
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.sql).toContain('ocorrencia_id');
    expect(inserts[0]?.sql).toMatch(/papel = \$8::papel_usuario AND u\.ativo/);
    expect(inserts[0]?.params).toEqual(['e9', 'OCORRENCIA_ABERTA', expect.any(String), expect.any(String), 'pedido-e9', null, 'oc-1', 'ADMINISTRADOR']);
    expect(f.publicados[0]).toEqual(expect.objectContaining({ ocorrenciaId: 'oc-1', pedidoId: 'pedido-e9', numeroPedido: 7 }));
  });

  it('retenção apaga publicados há mais de 24 h com SKIP LOCKED, no máximo uma vez por minuto (D-45)', async () => {
    const f = fixture();
    const agora = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await f.job.executar();
    await f.job.executar();
    agora.mockReturnValue(1_000_000 + 60_000);
    await f.job.executar();
    const limpezas = f.sqls.filter((s) => s.sql.startsWith('DELETE FROM outbox_eventos'));
    expect(limpezas).toHaveLength(2);
    expect(limpezas[0]?.sql).toMatch(/publicado_em < now\(\) - interval '24 hours'.*FOR UPDATE SKIP LOCKED/s);
  });
});

describe('agendamento do relay', () => {
  it('com JOBS_HABILITADOS=false não agenda o setInterval', () => {
    const agendar = jest.spyOn(globalThis, 'setInterval');
    const f = fixture({ jobs: false });
    f.job.onModuleInit();
    expect(agendar).not.toHaveBeenCalled();
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('agenda a cada 1 s e nunca roda dois lotes simultâneos', async () => {
    const f = fixture({ jobs: true });
    let liberar: () => void = () => undefined;
    f.transaction.mockImplementation(() => new Promise((r) => (liberar = () => r([]))));
    const agendar = jest.spyOn(globalThis, 'setInterval');
    f.job.onModuleInit();
    expect(agendar).toHaveBeenCalledWith(expect.any(Function), 1000);
    void f.job.executar();
    void f.job.executar();
    expect(f.transaction).toHaveBeenCalledTimes(1);
    liberar();
    f.job.onModuleDestroy();
  });
});
