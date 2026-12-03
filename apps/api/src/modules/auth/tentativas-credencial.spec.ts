import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { credencialBloqueada, registrarFalhaCredencial } from './tentativas-credencial.js';

type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

function fakeManager() {
  const query = jest.fn<Query>().mockResolvedValue([]);
  return { m: { query } as unknown as EntityManager, query };
}

describe('tentativas-credencial (RN-CON-10)', () => {
  it('reinicia janela_inicio_em na primeira falha após login bem-sucedido (falhas === 0)', async () => {
    const { m, query } = fakeManager();
    const agora = new Date('2026-06-01T12:10:00.000Z');
    const janelaInicio = new Date('2026-06-01T12:00:00.000Z'); // apenas 10 min atrás (< 15 min)

    await registrarFalhaCredencial(m, 'ana@exemplo.com', {
      falhas: 0,
      janela_inicio_em: janelaInicio,
      bloqueado_ate: null,
      agora,
    });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('UPDATE tentativas_login');
    expect(params).toEqual(['ana@exemplo.com', 1, true]);
  });

  it('incrementa falhas sem reiniciar janela quando já há falhas dentro de 15 minutos', async () => {
    const { m, query } = fakeManager();
    const agora = new Date('2026-06-01T12:10:00.000Z');
    const janelaInicio = new Date('2026-06-01T12:00:00.000Z');

    await registrarFalhaCredencial(m, 'ana@exemplo.com', {
      falhas: 2,
      janela_inicio_em: janelaInicio,
      bloqueado_ate: null,
      agora,
    });

    expect(query.mock.calls[0]?.[1]).toEqual(['ana@exemplo.com', 3, false]);
  });

  it('reinicia janela após expirar 15 minutos ou após bloqueio expirado', async () => {
    const agora = new Date('2026-06-01T12:20:00.000Z');

    const { m: m1, query: q1 } = fakeManager();
    await registrarFalhaCredencial(m1, 'ana@exemplo.com', {
      falhas: 3,
      janela_inicio_em: new Date('2026-06-01T12:05:00.000Z'), // exatos 15 min
      bloqueado_ate: null,
      agora,
    });
    expect(q1.mock.calls[0]?.[1]).toEqual(['ana@exemplo.com', 1, true]);

    const { m: m2, query: q2 } = fakeManager();
    await registrarFalhaCredencial(m2, 'ana@exemplo.com', {
      falhas: 5,
      janela_inicio_em: new Date('2026-06-01T12:10:00.000Z'),
      bloqueado_ate: new Date('2026-06-01T12:19:00.000Z'),
      agora,
    });
    expect(q2.mock.calls[0]?.[1]).toEqual(['ana@exemplo.com', 1, true]);
  });

  it('credencialBloqueada compara bloqueado_ate com agora do banco', () => {
    const agora = new Date('2026-06-01T12:00:00.000Z');
    expect(
      credencialBloqueada({
        falhas: 5,
        janela_inicio_em: agora,
        bloqueado_ate: new Date('2026-06-01T12:05:00.000Z'),
        agora,
      }),
    ).toBe(true);
    expect(
      credencialBloqueada({
        falhas: 5,
        janela_inicio_em: agora,
        bloqueado_ate: new Date('2026-06-01T11:59:59.000Z'),
        agora,
      }),
    ).toBe(false);
  });
});
