import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../../common/auth/acesso.js';
import { correlationIdStorage, type RequestContexto } from '../../../common/context/correlation-id.context.js';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { AvaliacoesService, recalcularNotaProduto } from '../../avaliacoes/avaliacoes.service.js';
import { AvaliacoesAdminController } from './avaliacoes-admin.controller.js';
import { AvaliacoesAdminService } from './avaliacoes-admin.service.js';

const AVALIACAO = '019a0e10-2222-7000-8000-000000000002';
const PRODUTO = '019a0e10-1111-7000-8000-000000000001';
const ADMIN = 'admin-1';
const agora = new Date('2026-01-02T03:04:05Z');
const sessao = { usuarioId: ADMIN, papel: 'ADMINISTRADOR' } as never;
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

const linha = (oculta: boolean) => ({
  id: AVALIACAO,
  produtoId: PRODUTO,
  produtoNome: 'Fone',
  clienteId: 'cli-1',
  autorNome: 'Cliente',
  nota: 1,
  comentario: 'ruim',
  oculta,
  motivoOcultacao: oculta ? 'Linguagem ofensiva' : null,
  ocultadaPorNome: oculta ? 'Admin' : null,
  ocultadaEm: oculta ? agora : null,
  criadoEm: agora,
  atualizadoEm: agora,
});

function fixture(opcoes: { oculta?: boolean; existe?: boolean } = {}) {
  let oculta = opcoes.oculta ?? false;
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.includes('SELECT produto_id FROM avaliacoes')) return opcoes.existe === false ? [] : [{ produto_id: PRODUTO }];
    if (sql.includes('FROM produtos WHERE id = $1 FOR UPDATE')) return [{ id: PRODUTO }];
    if (sql.includes('SELECT oculta, motivo_ocultacao')) return [{ oculta, motivo_ocultacao: oculta ? 'Linguagem ofensiva' : null }];
    if (sql.includes('UPDATE avaliacoes')) oculta = sql.includes('oculta = true');
    if (sql.includes('count(*)::int AS total')) return [{ total: 7 }];
    if (sql.includes('autorNome')) return [linha(oculta)];
    return [];
  });
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) =>
    fn({ query } as unknown as EntityManager),
  );
  const service = new AvaliacoesAdminService({ transaction, query } as unknown as DataSource);
  const achar = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho));
  const indice = (trecho: string) => query.mock.calls.findIndex(([sql]) => sql.includes(trecho));
  return { query, transaction, achar, indice, ctrl: new AvaliacoesAdminController(service) };
}

const comContexto = <T>(fn: () => Promise<T>) =>
  correlationIdStorage.run({ correlationId: 'corr-1', usuarioId: ADMIN } as RequestContexto, fn);

async function status(fn: () => Promise<unknown>) {
  const e = await Promise.resolve()
    .then(fn)
    .then(
      () => null,
      (x: unknown) => x,
    );
  expect(e).toBeInstanceOf(ProblemaException);
  return (e as ProblemaException).getStatus();
}

/** SQL do recálculo, tal como a função exportada o emite. */
async function sqlRecalculo() {
  const query = jest.fn<Query>().mockResolvedValue([]);
  await recalcularNotaProduto({ query } as unknown as EntityManager, PRODUTO);
  expect(query.mock.calls[0]![1]).toEqual([PRODUTO]);
  return query.mock.calls[0]![0];
}

const motivo = { motivo: '  Linguagem ofensiva  ' };

describe('moderação de Avaliações (UC-ADM-10)', () => {
  it('as três operações são só do Administrador, e os POSTs respondem 200', () => {
    for (const metodo of ['listar', 'ocultar', 'exibir'] as const)
      expect(Reflect.getMetadata(PAPEIS, AvaliacoesAdminController.prototype[metodo])).toEqual(['ADMINISTRADOR']);
    for (const metodo of ['ocultar', 'exibir'] as const)
      expect(Reflect.getMetadata('__httpCode__', AvaliacoesAdminController.prototype[metodo])).toBe(200);
  });

  it.each([{}, { motivo: '' }, { motivo: '      ' }, { motivo: 'abc' }, { motivo: 'x'.repeat(501) }, { ...motivo, nota: 5 }])(
    'ocultar com corpo inválido %# é 400 sem tocar o banco (2a)',
    async (corpo) => {
      const f = fixture();
      expect(await status(() => f.ctrl.ocultar(sessao, AVALIACAO, corpo))).toBe(400);
      expect(f.transaction).not.toHaveBeenCalled();
    },
  );

  it('ocultar trava o Produto, grava motivo e autor, recalcula e audita na mesma transação', async () => {
    const f = fixture();
    const saida = await comContexto(() => f.ctrl.ocultar(sessao, AVALIACAO, motivo));
    expect(saida).toMatchObject({ oculta: true, motivoOcultacao: 'Linguagem ofensiva', ocultadaPorNome: 'Admin', ocultadaEm: agora.toISOString(), nota: 1 });
    expect(f.transaction).toHaveBeenCalledTimes(1);
    expect(f.achar('UPDATE avaliacoes')![1]).toEqual([AVALIACAO, 'Linguagem ofensiva', ADMIN]);
    expect(f.achar('UPDATE avaliacoes')![0]).not.toMatch(/nota|comentario/);
    const recalculo = await sqlRecalculo();
    expect(f.indice('FOR UPDATE')).toBeLessThan(f.indice('SELECT oculta, motivo_ocultacao'));
    expect(f.indice('UPDATE avaliacoes')).toBeLessThan(f.indice(recalculo));
    expect(f.achar('INSERT INTO auditoria')![1]).toEqual([
      ADMIN,
      'avaliacoes',
      AVALIACAO,
      'ALTERACAO',
      JSON.stringify({ oculta: false, motivoOcultacao: null }),
      JSON.stringify({ oculta: true, motivoOcultacao: 'Linguagem ofensiva' }),
      'corr-1',
    ]);
  });

  it('exibir limpa a ocultação, recalcula e audita (*a)', async () => {
    const f = fixture({ oculta: true });
    const saida = await comContexto(() => f.ctrl.exibir(AVALIACAO));
    expect(saida).toMatchObject({ oculta: false, motivoOcultacao: null, ocultadaPorNome: null, ocultadaEm: null });
    expect(f.achar('UPDATE avaliacoes')![0]).toContain('oculta = false, motivo_ocultacao = NULL, ocultada_por_id = NULL, ocultada_em = NULL');
    expect(f.achar(await sqlRecalculo())).toBeDefined();
    expect(f.achar('INSERT INTO auditoria')![1]!.slice(3, 6)).toEqual([
      'ALTERACAO',
      JSON.stringify({ oculta: true, motivoOcultacao: 'Linguagem ofensiva' }),
      JSON.stringify({ oculta: false, motivoOcultacao: null }),
    ]);
  });

  it.each([true, false])('repetir a decisão (oculta=%s) não escreve nem audita', async (oculta) => {
    const f = fixture({ oculta });
    const saida = await comContexto(() => (oculta ? f.ctrl.ocultar(sessao, AVALIACAO, motivo) : f.ctrl.exibir(AVALIACAO)));
    expect(saida.oculta).toBe(oculta);
    expect(f.achar('UPDATE')?.[0]).toMatch(/FOR UPDATE/);
    expect(f.achar('UPDATE avaliacoes')).toBeUndefined();
    expect(f.achar('UPDATE produtos')).toBeUndefined();
    expect(f.achar('INSERT INTO auditoria')).toBeUndefined();
  });

  it('Avaliação inexistente ou id malformado é 404', async () => {
    expect(await status(() => fixture({ existe: false }).ctrl.exibir(AVALIACAO))).toBe(404);
    const f = fixture();
    expect(await status(() => f.ctrl.ocultar(sessao, 'x', motivo))).toBe(404);
    expect(await status(() => f.ctrl.exibir('x'))).toBe(404);
    expect(f.transaction).not.toHaveBeenCalled();
  });

  it('o Cliente usa o mesmo recálculo exportado ao editar', async () => {
    const query = jest.fn<Query>().mockImplementation(async (sql) => {
      if (sql.includes('cliente_id = $2')) return [{ id: AVALIACAO, produto_id: PRODUTO }];
      if (sql.includes('FOR UPDATE')) return [{ id: PRODUTO }];
      if (sql.includes('JOIN produtos')) return [{ ...linha(false), criado_em: agora, atualizado_em: agora }];
      return [];
    });
    const transaction = async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn({ query } as unknown as EntityManager);
    await new AvaliacoesService({ transaction } as unknown as DataSource).editar('cli-1', AVALIACAO, { nota: 5, comentario: null });
    const recalculo = await sqlRecalculo();
    expect(query.mock.calls.some(([sql]) => sql === recalculo)).toBe(true);
  });

  it('lista com os filtros do contrato, paginada, sem auditar', async () => {
    const f = fixture({ oculta: true });
    const saida = await f.ctrl.listar({ nota: '1', produtoId: PRODUTO, oculta: 'true', criadoDe: '2026-01-01T00:00:00Z', criadoAte: '2026-02-01T00:00:00Z', page: '2', size: '5' });
    expect(saida).toMatchObject({ page: 2, size: 5, total: 7, itens: [{ clienteId: 'cli-1', autorNome: 'Cliente', motivoOcultacao: 'Linguagem ofensiva' }] });
    const [sql, params] = f.achar('LIMIT')!;
    expect(params).toEqual([1, PRODUTO, true, '2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z', 5, 5]);
    expect(sql).toContain("anonimizado_em IS NOT NULL THEN 'Cliente'");
    expect(sql).toContain('ORDER BY a.criado_em DESC, a.id DESC');
    expect(f.achar('INSERT INTO auditoria')).toBeUndefined();
  });

  it('lista sem filtros usa os padrões', async () => {
    const f = fixture();
    await f.ctrl.listar({});
    expect(f.achar('LIMIT')![1]).toEqual([null, null, null, null, null, 20, 0]);
  });

  it.each([{ nota: '6' }, { produtoId: 'x' }, { oculta: '1' }, { criadoDe: '2026-01-01' }, { size: '51' }, { outro: 'a' }])(
    'filtro inválido %j é 400',
    async (query) => {
      expect(await status(() => fixture().ctrl.listar(query))).toBe(400);
    },
  );
});
