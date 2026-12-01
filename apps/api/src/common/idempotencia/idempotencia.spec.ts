import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { executarIdempotente, validarIdempotencyKey } from './idempotencia.js';

const usuarioId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const chave = 'bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
const entrada = {
  usuarioId,
  chave,
  operacao: 'CRIAR_PEDIDO' as const,
  recursoEfetivo: null,
  dto: { b: 2, a: 1 },
};
const resposta = { status: 201, corpo: { id: 'pedido' }, recursoId: usuarioId };

type Registro = {
  corpo_hash: Buffer;
  resposta_status: number | string;
  resposta_corpo: unknown;
  recurso_id: string | null;
  expirado: boolean;
};
function setup() {
  let registro: Registro | undefined;
  let bloqueado = false;
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.startsWith('SHOW')) return [{ transaction_isolation: 'read committed' }];
    if (sql.includes('pg_try_advisory')) return [{ adquirida: !bloqueado }];
    if (sql.startsWith('DELETE')) {
      if (registro?.expirado) registro = undefined;
      return [];
    }
    if (sql.startsWith('SELECT corpo_hash')) return registro ? [registro] : [];
    if (sql.includes('INSERT INTO idempotency_keys')) {
      registro = {
        corpo_hash: params[3] as Buffer,
        resposta_status: String(params[4]),
        resposta_corpo: JSON.parse(params[5] as string) as unknown,
        recurso_id: params[6] as string | null,
        expirado: false,
      };
      return [];
    }
    throw new Error('SQL inesperado');
  });
  const manager = { query, queryRunner: { isTransactionActive: true } } as unknown as EntityManager;
  return {
    manager,
    query,
    bloquear: () => {
      bloqueado = true;
    },
    expirar: () => {
      if (registro) registro.expirado = true;
    },
  };
}

describe('idempotência', () => {
  it('valida UUID v4 RFC e canonicaliza maiúsculas', () => {
    expect(validarIdempotencyKey(chave.toUpperCase())).toBe(chave);
    for (const valor of [
      undefined,
      '',
      chave.replace('-4bbb-', '-1bbb-'),
      chave.replace('-9bbb-', '-7bbb-'),
      ` ${chave}`,
      [chave],
    ]) {
      expect(() => validarIdempotencyKey(valor)).toThrow(
        expect.objectContaining({ codigo: 'IDEMPOTENCY_KEY_AUSENTE', status: 400 }),
      );
    }
  });
  it('executa uma vez e reproduz resposta com DTO em outra ordem', async () => {
    const { manager, query } = setup();
    const executar = jest.fn(async () => resposta);
    expect(await executarIdempotente(manager, entrada, executar)).toEqual({
      ...resposta,
      replay: false,
    });
    expect(
      await executarIdempotente(
        manager,
        { ...entrada, chave: chave.toUpperCase(), dto: { a: 1, b: 2 } },
        executar,
      ),
    ).toEqual({ ...resposta, replay: true });
    expect(executar).toHaveBeenCalledTimes(1);
    expect(query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO'))).toHaveLength(1);
  });
  it('recusa mudança de corpo, operação ou recurso', async () => {
    const { manager } = setup();
    await executarIdempotente(manager, entrada, async () => resposta);
    for (const mudanca of [
      { dto: { a: 2, b: 2 } },
      { operacao: 'CRIAR_PAGAMENTO' as const },
      { recursoEfetivo: usuarioId },
    ]) {
      await expect(
        executarIdempotente(manager, { ...entrada, ...mudanca }, async () => resposta),
      ).rejects.toMatchObject({ codigo: 'IDEMPOTENCIA_CORPO_DIFERENTE', status: 422 });
    }
  });
  it('responde imediatamente quando o lock está ocupado', async () => {
    const { manager, query, bloquear } = setup();
    bloquear();
    const executar = jest.fn(async () => resposta);
    await expect(executarIdempotente(manager, entrada, executar)).rejects.toMatchObject({
      codigo: 'IDEMPOTENCIA_EM_ANDAMENTO',
      status: 409,
    });
    expect(executar).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('reutiliza chave vencida somente depois de adquirir lock', async () => {
    const { manager, query, expirar } = setup();
    await executarIdempotente(manager, entrada, async () => resposta);
    expirar();
    query.mockClear();
    const resultado = await executarIdempotente(
      manager,
      { ...entrada, dto: { a: 3, b: 2 } },
      async () => resposta,
    );
    expect(resultado.replay).toBe(false);
    expect(query.mock.calls[1]?.[0]).toContain('pg_try_advisory');
    expect(query.mock.calls[2]?.[0]).toContain('expira_em <= now()');
  });
  it('não insere quando negócio falha e exige transação ativa', async () => {
    const { manager, query } = setup();
    await expect(
      executarIdempotente(manager, entrada, async () => {
        throw new Error('falhou');
      }),
    ).rejects.toThrow('falhou');
    expect(query.mock.calls.some(([sql]) => sql.includes('INSERT INTO'))).toBe(false);
    await expect(
      executarIdempotente(
        { queryRunner: null } as unknown as EntityManager,
        entrada,
        async () => resposta,
      ),
    ).rejects.toThrow('transação ativa');
  });
});
