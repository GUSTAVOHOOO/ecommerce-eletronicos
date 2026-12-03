import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { correlationIdStorage, type RequestContexto } from '../context/correlation-id.context.js';
import { diffAlteracao, registrarAuditoria } from './registrar-auditoria.js';

type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

const ID = '019a0e10-1111-7000-8000-000000000001';

function fake() {
  const query = jest.fn<Query>().mockResolvedValue([]);
  return { m: { query } as unknown as EntityManager, query };
}

function json(valor: unknown) {
  return typeof valor === 'string' ? (JSON.parse(valor) as unknown) : valor;
}

describe('registrarAuditoria', () => {
  it('insere pela conexão do chamador com autor e correlationId do contexto', async () => {
    const { m, query } = fake();
    const ctx: RequestContexto = { correlationId: 'corr-1', usuarioId: 'admin-1' };
    await correlationIdStorage.run(ctx, () =>
      registrarAuditoria(m, {
        entidade: 'produtos',
        entidadeId: ID,
        acao: 'ALTERACAO',
        antes: { nome: 'A' },
        depois: { nome: 'B' },
      }),
    );
    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0] ?? [];
    expect(sql).toMatch(/^INSERT INTO auditoria \(autor_id, entidade, entidade_id, acao, antes, depois, correlation_id\)/);
    expect(sql).toContain('$5::jsonb');
    expect(sql).toContain('$6::jsonb');
    expect(params).toEqual(['admin-1', 'produtos', ID, 'ALTERACAO', '{"nome":"A"}', '{"nome":"B"}', 'corr-1']);
    expect(ctx.auditorias).toBe(1);
  });

  it('sem contexto (job): autor e correlation_id nulos (Sistema)', async () => {
    const { m, query } = fake();
    await registrarAuditoria(m, { entidade: 'cupons', entidadeId: ID, acao: 'DESATIVACAO', antes: { ativo: true }, depois: { ativo: false } });
    const params = query.mock.calls[0]?.[1] ?? [];
    expect(params[0]).toBeNull();
    expect(params[6]).toBeNull();
  });

  it('contexto sem usuário autenticado: autor nulo, correlationId mantido', async () => {
    const { m, query } = fake();
    await correlationIdStorage.run({ correlationId: 'corr-2' }, () =>
      registrarAuditoria(m, { entidade: 'cupons', entidadeId: ID, acao: 'CRIACAO', depois: { codigo: 'X' } }),
    );
    const params = query.mock.calls[0]?.[1] ?? [];
    expect(params[0]).toBeNull();
    expect(params[4]).toBeNull();
    expect(params[6]).toBe('corr-2');
  });

  it('autorId explícito sobrescreve contexto (string ou null) e undefined usa contexto', async () => {
    const { m: m1, query: q1 } = fake();
    await correlationIdStorage.run({ correlationId: 'corr-cad' }, () =>
      registrarAuditoria(m1, {
        autorId: ID,
        entidade: 'usuarios',
        entidadeId: ID,
        acao: 'CRIACAO',
        depois: { consentimentoMarketing: true },
      }),
    );
    expect(q1.mock.calls[0]?.[1]?.[0]).toBe(ID);
    expect(q1.mock.calls[0]?.[1]?.[6]).toBe('corr-cad');

    const { m: m2, query: q2 } = fake();
    await correlationIdStorage.run({ correlationId: 'corr-nulo', usuarioId: 'admin-1' }, () =>
      registrarAuditoria(m2, {
        autorId: null,
        entidade: 'usuarios',
        entidadeId: ID,
        acao: 'DESATIVACAO',
        antes: { ativo: true },
        depois: { ativo: false },
      }),
    );
    expect(q2.mock.calls[0]?.[1]?.[0]).toBeNull();
  });

  it('conta cada chamada no contexto da requisição', async () => {
    const { m } = fake();
    const ctx: RequestContexto = { correlationId: 'c' };
    await correlationIdStorage.run(ctx, async () => {
      await registrarAuditoria(m, { entidade: 'a', entidadeId: ID, acao: 'ATIVACAO', antes: {}, depois: {} });
      await registrarAuditoria(m, { entidade: 'a', entidadeId: ID, acao: 'EXCLUSAO', antes: {} });
    });
    expect(ctx.auditorias).toBe(2);
  });

  it.each([
    ['CRIACAO com antes', { acao: 'CRIACAO' as const, antes: { a: 1 }, depois: { a: 2 } }],
    ['EXCLUSAO com depois', { acao: 'EXCLUSAO' as const, antes: { a: 1 }, depois: { a: 2 } }],
  ])('%s viola ck_auditoria_acao: falha alto sem gravar', async (_nome, e) => {
    const { m, query } = fake();
    await expect(registrarAuditoria(m, { entidade: 'x', entidadeId: ID, ...e })).rejects.toThrow(/ck_auditoria_acao/);
    expect(query).not.toHaveBeenCalled();
  });

  it('CRIACAO grava antes nulo; EXCLUSAO grava depois nulo', async () => {
    const { m, query } = fake();
    await registrarAuditoria(m, { entidade: 'x', entidadeId: ID, acao: 'CRIACAO', antes: null, depois: { a: 1 } });
    await registrarAuditoria(m, { entidade: 'x', entidadeId: ID, acao: 'EXCLUSAO', antes: { a: 1 } });
    expect(query.mock.calls[0]?.[1]?.slice(4, 6)).toEqual([null, '{"a":1}']);
    expect(query.mock.calls[1]?.[1]?.slice(4, 6)).toEqual(['{"a":1}', null]);
  });

  it.each([
    'senha',
    'senhaHash',
    'senha_hash',
    'senhaTemporaria',
    'SenhaAtual',
    'hash',
    'arquivoHash',
    'token',
    'tokenRenovacao',
    'token_hash',
    'cvv',
    'CVV',
    'numero_cartao',
  ])('remove a chave sensível %s em qualquer nível (RNF-SEG-22)', async (chave) => {
    const { m, query } = fake();
    const antes = { [chave]: 's', nome: 'A', aninhado: { [chave]: 's', ok: 1 }, lista: [{ [chave]: 's', ok: 2 }] };
    await registrarAuditoria(m, { entidade: 'usuarios', entidadeId: ID, acao: 'ALTERACAO', antes, depois: antes });
    const params = query.mock.calls[0]?.[1] ?? [];
    const esperado = { nome: 'A', aninhado: { ok: 1 }, lista: [{ ok: 2 }] };
    expect(json(params[4])).toEqual(esperado);
    expect(json(params[5])).toEqual(esperado);
  });

  it('preserva datas, nulos e chaves não sensíveis', async () => {
    const { m, query } = fake();
    const data = new Date('2026-01-02T03:04:05Z');
    await registrarAuditoria(m, {
      entidade: 'cupons',
      entidadeId: ID,
      acao: 'ALTERACAO',
      antes: { validoAte: data, descricao: null, papel: 'CLIENTE' },
      depois: { validoAte: null },
    });
    expect(json(query.mock.calls[0]?.[1]?.[4])).toEqual({ validoAte: data.toISOString(), descricao: null, papel: 'CLIENTE' });
  });
});

describe('diffAlteracao', () => {
  it('só as colunas que mudaram, com valor anterior e novo', () => {
    expect(
      diffAlteracao(
        { nome: 'A', preco: 100, ativo: true, tags: ['x'] },
        { nome: 'B', preco: 100, ativo: true, tags: ['x', 'y'] },
      ),
    ).toEqual({ antes: { nome: 'A', tags: ['x'] }, depois: { nome: 'B', tags: ['x', 'y'] } });
  });

  it('coluna que aparece só de um lado conta como mudança (nulo do outro)', () => {
    expect(diffAlteracao({ a: 1 }, { b: 2 })).toEqual({ antes: { a: 1, b: null }, depois: { a: null, b: 2 } });
  });

  it('datas iguais não são mudança; sem mudança devolve objetos vazios', () => {
    const d = () => new Date('2026-01-01T00:00:00Z');
    expect(diffAlteracao({ quando: d(), n: 1 }, { quando: d(), n: 1 })).toEqual({ antes: {}, depois: {} });
  });
});
