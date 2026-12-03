import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../../common/auth/acesso.js';
import { inicioDoAtraso } from '../../../common/tempo/dias-uteis.js';
import { PainelAdminController } from './painel-admin.controller.js';
import { PainelAdminService } from './painel-admin.service.js';

type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;
interface Dados {
  totais?: Record<string, string>;
  status?: Array<{ status: string; quantidade: string }>;
  produtos?: unknown[];
}

/** O node-pg devolve SUM(bigint) e count(*) como texto; o fake faz o mesmo. */
const SEM_PEDIDOS = {
  pagoDia: '0',
  estornoDia: '0',
  pagoMes: '0',
  estornoMes: '0',
  pedidosMes: '0',
  atrasados: '0',
  ocorrencias: '0',
};

function fixture(dados: Dados = {}) {
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.includes('"pagoMes"')) return [{ ...SEM_PEDIDOS, ...dados.totais }];
    if (sql.includes('GROUP BY status')) return dados.status ?? [];
    if (sql.includes('FROM produtos')) return dados.produtos ?? [];
    return [];
  });
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) =>
    fn({ query } as unknown as EntityManager),
  );
  const service = new PainelAdminService({ transaction } as unknown as DataSource);
  const achar = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho))!;
  return { query, transaction, service, achar };
}

const AGORA = new Date('2026-12-15T15:00:00Z');
const periodos = async (agora: string) => {
  const f = fixture();
  await f.service.obter(new Date(agora));
  return (f.achar('"pagoMes"')[1] as Date[]).slice(0, 4).map((d) => d.toISOString());
};

describe('PainelAdminService.obter (UC-ADM-11, TC-ADM-13)', () => {
  it('sem Pedidos mostra zero, os 6 Status e não divide por zero (2a)', async () => {
    await expect(fixture().service.obter(AGORA)).resolves.toEqual({
      receitaDiaCentavos: 0,
      receitaMesCentavos: 0,
      ticketMedioMesCentavos: 0,
      pedidosPorStatus: ['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO'].map(
        (status) => ({ status, quantidade: 0 }),
      ),
      produtosAbaixoEstoqueMinimo: [],
      totalPedidosAtrasados: 0,
      totalOcorrenciasAbertas: 0,
    });
  });

  it('receita é o pago menos o Estorno concluído no período: 300 + 500 - 200 = 600', async () => {
    const produto = { id: 'p-1', nome: 'Hub', estoque: 5, estoqueMinimo: 5 };
    const f = fixture({
      totais: { pagoDia: '50000', estornoDia: '20000', pagoMes: '80000', estornoMes: '20000', pedidosMes: '2', atrasados: '3', ocorrencias: '1' },
      status: [{ status: 'PAGO', quantidade: '2' }],
      produtos: [produto],
    });
    const painel = await f.service.obter(AGORA);
    expect(painel).toMatchObject({
      receitaDiaCentavos: 30000,
      receitaMesCentavos: 60000,
      ticketMedioMesCentavos: 30000,
      produtosAbaixoEstoqueMinimo: [produto],
      totalPedidosAtrasados: 3,
      totalOcorrenciasAbertas: 1,
    });
    expect(painel.pedidosPorStatus[1]).toEqual({ status: 'PAGO', quantidade: 2 });
    const [sql] = f.achar('"pagoMes"');
    expect(sql).toContain("e.status = 'CONCLUIDO'");
    expect(sql).toContain('e.concluido_em >=');
    expect(sql).toContain('p.pago_em >=');
    expect(sql).toContain("o.status = 'ABERTA'");
    expect(f.achar('FROM produtos')[0]).toContain('ativo AND estoque <= estoque_minimo');
  });

  it.each([
    ['5', 2], // 2,5 arredonda para o par
    ['7', 4], // 3,5 arredonda para o par
  ])('ticket médio de %s centavos em 2 Pedidos é half-even (RN-PRC-12)', async (pagoMes, ticket) => {
    const painel = await fixture({ totais: { pagoMes, pedidosMes: '2' } }).service.obter(AGORA);
    expect(painel.ticketMedioMesCentavos).toBe(ticket);
  });

  it('receita pode ficar negativa; o ticket para em zero porque o contrato exige minimum 0', async () => {
    const painel = await fixture({ totais: { pagoMes: '100', estornoMes: '900', pedidosMes: '1' } }).service.obter(AGORA);
    expect(painel).toMatchObject({ receitaMesCentavos: -800, ticketMedioMesCentavos: 0 });
  });

  it('dia e mês viram à meia-noite de America/Sao_Paulo', async () => {
    await expect(periodos('2026-12-01T02:59:59Z')).resolves.toEqual([
      '2026-11-30T03:00:00.000Z',
      '2026-12-01T03:00:00.000Z',
      '2026-11-01T03:00:00.000Z',
      '2026-12-01T03:00:00.000Z',
    ]);
    await expect(periodos('2026-12-01T03:00:00Z')).resolves.toEqual([
      '2026-12-01T03:00:00.000Z',
      '2026-12-02T03:00:00.000Z',
      '2026-12-01T03:00:00.000Z',
      '2027-01-01T03:00:00.000Z',
    ]);
  });

  it('atrasados usam o limite da fila, pulando o fim de semana (RN-LOG-06)', async () => {
    const segunda = new Date('2026-12-07T13:00:00Z'); // 10h em São Paulo
    const f = fixture();
    await f.service.obter(segunda);
    const [sql, params] = f.achar('"pagoMes"');
    expect(params![4]).toEqual(new Date('2026-12-03T13:00:00Z'));
    expect(params![4]).toEqual(inicioDoAtraso(segunda));
    expect(sql).toContain("p.status IN ('PAGO', 'EM_SEPARACAO') AND p.pago_em < $5::timestamptz");
  });

  it('lê numa única transação somente leitura, com 3 consultas e sem escrita', async () => {
    const f = fixture();
    await f.service.obter(AGORA);
    expect(f.transaction).toHaveBeenCalledTimes(1);
    expect(f.transaction.mock.calls[0]![0]).toBe('REPEATABLE READ');
    const sqls = f.query.mock.calls.map(([sql]) => sql);
    expect(sqls[0]).toBe('SET TRANSACTION READ ONLY');
    expect(sqls).toHaveLength(4);
    expect(sqls.join(' ')).not.toMatch(/INSERT|UPDATE |DELETE/);
  });

  it('a rota é só do Administrador', async () => {
    const f = fixture();
    const ctrl = new PainelAdminController(f.service);
    expect(Reflect.getMetadata(PAPEIS, PainelAdminController.prototype.obter)).toEqual(['ADMINISTRADOR']);
    await expect(ctrl.obter()).resolves.toHaveProperty('pedidosPorStatus');
  });
});
