import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { ExpiracaoPrazoJob } from './expiracao-prazo.job.js';

const EXPIRACAO = 'Devolução por expiração do Prazo de Pagamento';

type Chamada = { pedidoId: string; sql: string; params: unknown[] };
type Pedido = {
  id: string;
  numero: string;
  /** Resultado da revalidação dentro da transação; false simula Pedido já pago. */
  vencido?: boolean;
  itens?: Array<{ produto_id: string; quantidade: number }>;
  cupomId?: string;
  falha?: boolean;
};

/** Como o PostgresQueryRunner do TypeORM: UPDATE/DELETE fora de CTE devolvem [linhas, contagem], mesmo com RETURNING. */
const comoTypeorm = (sql: string, linhas: unknown[]): unknown[] =>
  /^\s*(UPDATE|DELETE)\b/i.test(sql) ? [linhas, linhas.length] : linhas;

function fixture(pedidos: Pedido[], opcoes: { lote?: string[][] } = {}) {
  const chamadas: Chamada[] = [];
  const selecoes: Array<{ sql: string; params: unknown[] }> = [];
  const porId = new Map(pedidos.map((p) => [p.id, p]));
  const estoque = new Map<string, number>();
  let rodada = 0;

  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    selecoes.push({ sql, params });
    const excluidos = new Set(params[0] as string[]);
    const roteiro = opcoes.lote?.[rodada++];
    const ids = roteiro ?? pedidos.map((p) => p.id);
    return ids.filter((id) => !excluidos.has(id)).map((id) => ({ id }));
  });

  const transaction = jest.fn(
    async (_iso: string, cb: (m: EntityManager) => Promise<unknown>): Promise<unknown> => {
      let atual: Pedido | undefined;
      const responder = (sql: string, params: unknown[]): unknown[] => {
          if (sql.includes('FROM pedidos') && sql.includes('FOR UPDATE')) {
            atual = porId.get(params[0] as string);
            if (!atual || atual.vencido === false) return [];
            return [{ id: atual.id, numero: atual.numero, status: 'AGUARDANDO_PAGAMENTO' }];
          }
          if (!atual) throw new Error('Escrita antes de travar o Pedido.');
          chamadas.push({ pedidoId: atual.id, sql, params });
          if (atual.falha && sql.startsWith('UPDATE pedidos')) throw new Error('falha simulada');
          if (sql.includes('FROM itens_pedido')) return atual.itens ?? [];
          if (sql.includes('UPDATE produtos')) {
            const novo = (estoque.get(params[0] as string) ?? 10) + (params[1] as number);
            estoque.set(params[0] as string, novo);
            return [{ estoque: novo }];
          }
          if (sql.includes('UPDATE usos_cupom'))
            return atual.cupomId ? [{ cupom_id: atual.cupomId }] : [];
          return [];
      };
      const m = {
        query: jest.fn(async (sql: string, params: unknown[] = []) => comoTypeorm(sql, responder(sql, params))),
      } as unknown as EntityManager;
      return cb(m);
    },
  );

  let habilitado = true;
  const config = {
    get: (chave: string) => (chave === 'JOBS_HABILITADOS' ? habilitado : undefined),
  } as unknown as ConfigService<ApiEnv, true>;
  const job = new ExpiracaoPrazoJob({ query, transaction } as unknown as DataSource, config);
  const desligar = () => {
    habilitado = false;
  };
  const de = (pedidoId: string) => chamadas.filter((c) => c.pedidoId === pedidoId);
  return { job, query, transaction, chamadas, selecoes, de, desligar };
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

describe('job de expiração do Prazo de Pagamento (UC-SIS-02)', () => {
  it('seleciona vencidos com FOR UPDATE SKIP LOCKED e processa cada um em transação própria', async () => {
    const f = fixture([
      { id: 'p1', numero: '100001' },
      { id: 'p2', numero: '100002' },
    ]);
    await expect(f.job.processarLote()).resolves.toBe(2);
    const [primeira] = f.selecoes;
    expect(primeira?.sql).toContain("status = 'AGUARDANDO_PAGAMENTO'");
    expect(primeira?.sql).toContain('prazo_pagamento_em <= now()');
    expect(primeira?.sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(primeira?.sql).toContain('LIMIT 50');
    expect(f.transaction).toHaveBeenCalledTimes(2);
    expect(f.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
  });

  it('cancela Pedido, expira Pagamento, devolve Estoque e Cupom, grava Histórico e outbox na mesma transação', async () => {
    const f = fixture([
      {
        id: 'p1',
        numero: '100001',
        itens: [{ produto_id: 'prod-a', quantidade: 2 }],
        cupomId: 'cupom-1',
      },
    ]);
    await f.job.processarLote();
    const sqls = f.de('p1').map((c) => c.sql);
    const achar = (trecho: string) => f.de('p1').find((c) => c.sql.includes(trecho));

    const pedido = achar('UPDATE pedidos');
    expect(pedido?.sql).toContain('cancelado_em = now()');
    expect(pedido?.sql).toContain('motivo_cancelamento');
    expect(pedido?.params).toEqual(['p1', 'CANCELADO', 'Prazo de Pagamento expirado.']);
    expect(achar('UPDATE pagamentos')?.sql).toMatch(
      /status = 'EXPIRADO'.*pedido_id = \$1 AND status = 'PENDENTE'/,
    );
    expect(achar('UPDATE produtos')?.params).toEqual(['prod-a', 2]);
    const mov = achar('INSERT INTO movimentacoes_estoque');
    expect(mov?.sql).toContain("'DEVOLUCAO'");
    expect(mov?.params).toEqual(['prod-a', 2, 12, 'p1', EXPIRACAO, null]);
    expect(achar('UPDATE usos_cupom')?.sql).toContain('devolvido_em = now()');
    expect(achar('UPDATE cupons')?.params).toEqual(['cupom-1']);
    expect(achar('UPDATE cupons')?.sql).toContain('usos = usos - 1');
    expect(achar('INSERT INTO historico_pedido')?.params).toEqual([
      'p1',
      'AGUARDANDO_PAGAMENTO',
      'CANCELADO',
      null,
      'SISTEMA',
      'Prazo de Pagamento expirado.',
    ]);
    const outbox = achar('INSERT INTO outbox_eventos');
    expect(outbox?.params[0]).toBe('PEDIDO_STATUS_ALTERADO');
    expect(outbox?.params[1]).toBe('p1');
    expect(JSON.parse(outbox?.params[2] as string)).toEqual({
      pedidoId: 'p1',
      numeroPedido: 100001,
      statusAnterior: 'AGUARDANDO_PAGAMENTO',
      statusNovo: 'CANCELADO',
    });
    expect(f.transaction).toHaveBeenCalledTimes(1);
    expect(sqls.length).toBeGreaterThan(0);
  });

  it('devolve o Estoque em ordem crescente de produto_id', async () => {
    const f = fixture([
      {
        id: 'p1',
        numero: '100001',
        itens: [
          { produto_id: 'prod-c', quantidade: 1 },
          { produto_id: 'prod-a', quantidade: 3 },
          { produto_id: 'prod-b', quantidade: 2 },
        ],
      },
    ]);
    await f.job.processarLote();
    const ordem = f
      .de('p1')
      .filter((c) => c.sql.includes('UPDATE produtos'))
      .map((c) => c.params[0]);
    expect(ordem).toEqual(['prod-a', 'prod-b', 'prod-c']);
    expect(f.de('p1').find((c) => c.sql.includes('FROM itens_pedido'))?.sql).toContain(
      'ORDER BY produto_id',
    );
  });

  it('lê Estoque resultante e Cupom do RETURNING via CTE, não do [linhas, contagem] do UPDATE', async () => {
    const f = fixture([
      {
        id: 'p1',
        numero: '100001',
        itens: [
          { produto_id: 'prod-a', quantidade: 1 },
          { produto_id: 'prod-b', quantidade: 4 },
        ],
        cupomId: 'cupom-9',
      },
    ]);
    await expect(f.job.processarLote()).resolves.toBe(1);
    const de = f.de('p1');
    for (const trecho of ['UPDATE produtos', 'UPDATE usos_cupom'])
      expect(de.find((c) => c.sql.includes(trecho))?.sql).toMatch(/^WITH \w+ AS \(UPDATE .* RETURNING .*\) SELECT .* FROM \w+$/);
    const movs = de.filter((c) => c.sql.includes('INSERT INTO movimentacoes_estoque')).map((c) => c.params);
    expect(movs).toEqual([
      ['prod-a', 1, 11, 'p1', EXPIRACAO, null],
      ['prod-b', 4, 14, 'p1', EXPIRACAO, null],
    ]);
    expect(de.filter((c) => c.sql.startsWith('UPDATE cupons')).map((c) => c.params)).toEqual([['cupom-9']]);
  });

  it('sem Cupom no Pedido não mexe no limite do Cupom', async () => {
    const f = fixture([{ id: 'p1', numero: '100001' }]);
    await f.job.processarLote();
    expect(f.de('p1').some((c) => c.sql.startsWith('UPDATE cupons'))).toBe(false);
  });

  it('revalida dentro da transação e desiste se o Pedido já foi pago', async () => {
    const f = fixture([
      { id: 'pago', numero: '100001', vencido: false },
      { id: 'p2', numero: '100002' },
    ]);
    await expect(f.job.processarLote()).resolves.toBe(1);
    expect(f.de('pago')).toEqual([]);
    expect(f.de('p2').length).toBeGreaterThan(0);
  });

  it('falha de um Pedido não impede os outros e loga só o pedidoId', async () => {
    const f = fixture([
      { id: 'ruim', numero: '100001', falha: true },
      { id: 'p2', numero: '100002' },
    ]);
    await expect(f.job.processarLote()).resolves.toBe(1);
    expect(f.de('p2').some((c) => c.sql.includes('INSERT INTO outbox_eventos'))).toBe(true);
    expect(erro).toHaveBeenCalledWith({
      evento: 'EXPIRACAO_PRAZO_FALHA',
      pedidoId: 'ruim',
      erro: 'falha simulada',
    });
  });

  it('repete lotes enquanto houver vencidos, excluindo os já tentados', async () => {
    const primeiro = Array.from({ length: 50 }, (_, i) => `a${i}`);
    const pedidos = [...primeiro, 'b0'].map((id, i) => ({ id, numero: String(100000 + i) }));
    const f = fixture(pedidos, { lote: [primeiro, ['b0', 'a0'], []] });
    await expect(f.job.processarLote()).resolves.toBe(51);
    // A 2ª rodada veio com menos de 50: não há mais vencidos livres, então para.
    expect(f.selecoes).toHaveLength(2);
    expect(f.selecoes[0]?.params[0]).toEqual([]);
    expect(f.selecoes[1]?.params[0]).toEqual(primeiro);
    expect(f.transaction).toHaveBeenCalledTimes(51);
  });

  it('não entra em laço quando um lote inteiro falha', async () => {
    const pedidos = Array.from({ length: 50 }, (_, i) => ({
      id: `r${i}`,
      numero: String(100000 + i),
      falha: true,
    }));
    const f = fixture(pedidos);
    await expect(f.job.processarLote()).resolves.toBe(0);
    expect(f.selecoes).toHaveLength(2);
    expect(f.transaction).toHaveBeenCalledTimes(50);
  });
});

describe('agendamento do job de expiração', () => {
  it('agenda a cada 60 s e loga a contagem de cancelados', async () => {
    jest.useFakeTimers();
    const f = fixture([{ id: 'p1', numero: '100001' }]);
    const intervalo = jest.spyOn(global, 'setInterval');
    f.job.onModuleInit();
    expect(intervalo).toHaveBeenCalledWith(expect.any(Function), 60_000);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(f.transaction).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith({ evento: 'EXPIRACAO_PRAZO_LOTE', cancelados: 1 });
    f.job.onModuleDestroy();
  });

  it('com JOBS_HABILITADOS=false não agenda', () => {
    const f = fixture([]);
    f.desligar();
    const intervalo = jest.spyOn(global, 'setInterval');
    f.job.onModuleInit();
    expect(intervalo).not.toHaveBeenCalled();
    f.job.onModuleDestroy();
  });

  it('trava de reentrada: não inicia nova execução enquanto a anterior roda', async () => {
    jest.useFakeTimers();
    const f = fixture([]);
    let liberar: (v: Array<{ id: string }>) => void = () => undefined;
    f.query.mockImplementationOnce(
      () => new Promise<Array<{ id: string }>>((resolve) => (liberar = resolve)),
    );
    f.job.onModuleInit();
    await jest.advanceTimersByTimeAsync(60_000);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(f.query).toHaveBeenCalledTimes(1);
    liberar([]);
    await jest.advanceTimersByTimeAsync(60_000);
    expect(f.query).toHaveBeenCalledTimes(2);
    f.job.onModuleDestroy();
  });
});
