import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { correlationIdStorage } from '../../common/context/correlation-id.context.js';
import type { EnvioEstornosJob } from '../pagamentos/envio-estornos.job.js';
import type { EstornosService } from '../pagamentos/estornos.service.js';
import { cancelarPedidoNaTransacao } from './cancelamento-na-transacao.js';
import { CancelamentoPedidoService } from './cancelamento-pedido.service.js';
import type { ConsultaPedidosService } from './consulta-pedidos.service.js';
import type { StatusPedido } from './transicao-pedido.js';

const PEDIDO = '019a0e10-1111-7000-8000-000000000001';
const OC = '019a0e10-2222-7000-8000-000000000002';
const ADMIN = 'admin-1';
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

function banco(status: StatusPedido, opcoes: { aberta?: boolean; aprovados?: string[] } = {}) {
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.includes('FROM pedidos WHERE id = $1 FOR UPDATE'))
      return [{ id: PEDIDO, numero: '100001', status, cliente_id: 'cli-1' }];
    if (sql.includes('UPDATE ocorrencias')) return opcoes.aberta ? [{ id: OC }] : [];
    if (sql.includes("status = 'APROVADO'")) return (opcoes.aprovados ?? []).map((id) => ({ id }));
    if (sql.includes('FROM itens_pedido')) return [{ produto_id: 'prod-1', quantidade: 2 }];
    if (sql.includes('UPDATE produtos')) return [{ estoque: 7 }];
    if (sql.includes('FROM usuarios WHERE id')) return [{ id: 'cli-1', nome: 'Ana', email: 'a@x.com', anonimizado: false }];
    return [];
  });
  const m = { query } as unknown as EntityManager;
  const solicitar = jest.fn(async (_m: EntityManager, e: { pagamentoId: string }) => ({ id: `est-${e.pagamentoId}` }));
  const achar = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho));
  const todas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  return { m, query, solicitar, achar, todas, estornos: { solicitar } as unknown as EstornosService };
}

describe('cancelarPedidoNaTransacao', () => {
  it('Cliente: transiciona, cancela Pagamento pendente, pede Estorno, devolve reservas e não audita', async () => {
    const b = banco('PAGO', { aprovados: ['pag-1'] });
    const r = await cancelarPedidoNaTransacao(b.m, b.estornos, {
      pedidoId: PEDIDO,
      ator: { papel: 'CLIENTE', usuarioId: 'cli-1' },
      motivo: null,
    });
    expect(r).toEqual(expect.objectContaining({ mudou: true, de: 'PAGO', estornos: ['est-pag-1'] }));
    expect(b.achar("status = 'PENDENTE'")?.[1]).toEqual([PEDIDO]);
    expect(b.solicitar.mock.calls[0]?.[1]).toEqual({ pagamentoId: 'pag-1', motivo: 'Cancelamento pelo Cliente', solicitadoPorId: 'cli-1' });
    expect(b.achar('INSERT INTO movimentacoes_estoque')?.[1]).toEqual([
      'prod-1',
      2,
      7,
      PEDIDO,
      'Devolução por cancelamento do Pedido',
      'cli-1',
    ]);
    expect(b.achar('outbox_eventos')?.[1]?.[0]).toBe('PEDIDO_STATUS_ALTERADO');
    expect(b.achar('INSERT INTO auditoria')).toBeUndefined();
  });

  it('Administrador: a auditoria do Pedido vai junto na função extraída e autor_id vai na devolução', async () => {
    const b = banco('EM_SEPARACAO');
    await cancelarPedidoNaTransacao(b.m, b.estornos, {
      pedidoId: PEDIDO,
      ator: { papel: 'ADMINISTRADOR', usuarioId: ADMIN },
      motivo: 'Fraude suspeita',
    });
    expect(b.achar('INSERT INTO movimentacoes_estoque')?.[1]?.[5]).toBe(ADMIN);
    expect(b.achar('INSERT INTO auditoria')?.[1]?.slice(1, 6)).toEqual([
      'pedidos',
      PEDIDO,
      'ALTERACAO',
      JSON.stringify({ status: 'EM_SEPARACAO' }),
      JSON.stringify({ status: 'CANCELADO', motivo: 'Fraude suspeita' }),
    ]);
  });

  it('já Cancelado: mudou false, sem escrita nem Estorno', async () => {
    const b = banco('CANCELADO', { aprovados: ['pag-1'] });
    const r = await cancelarPedidoNaTransacao(b.m, b.estornos, {
      pedidoId: PEDIDO,
      ator: { papel: 'ADMINISTRADOR', usuarioId: ADMIN },
      motivo: 'Motivo válido',
    });
    expect(r).toEqual(expect.objectContaining({ mudou: false, estornos: [] }));
    expect(b.query.mock.calls.filter(([sql]) => /^\s*(INSERT|UPDATE|DELETE|WITH)/i.test(sql))).toHaveLength(0);
  });
});

describe('regra P1: cancelamento com Ocorrência aberta', () => {
  function servico(b: ReturnType<typeof banco>) {
    const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(b.m));
    return new CancelamentoPedidoService(
      { transaction } as unknown as DataSource,
      { obterDetalhe: async () => ({ id: PEDIDO, status: 'CANCELADO' }) } as unknown as ConsultaPedidosService,
      b.estornos,
      { enviar: async () => true } as unknown as EnvioEstornosJob,
    );
  }

  it('o Administrador resolve a Ocorrência aberta como PEDIDO_CANCELADO na mesma transação, com o motivo', async () => {
    const b = banco('PAGO', { aberta: true });
    await correlationIdStorage.run({ correlationId: 'c', usuarioId: ADMIN }, () =>
      servico(b).cancelarPeloAdmin(ADMIN, PEDIDO, 'Fraude suspeita'),
    );
    const [sql, params] = b.achar('UPDATE ocorrencias') ?? [];
    expect(sql).toMatch(/WHERE pedido_id = \$1 AND status = 'ABERTA' RETURNING id\) SELECT/);
    expect(params).toEqual([PEDIDO, 'PEDIDO_CANCELADO', 'Fraude suspeita', ADMIN]);
    const sqls = b.query.mock.calls.map(([s]) => s);
    expect(sqls.findIndex((s) => s.includes('UPDATE ocorrencias'))).toBeGreaterThan(
      sqls.findIndex((s) => s.includes('FROM pedidos WHERE id = $1 FOR UPDATE')),
    );
    expect(b.todas('INSERT INTO auditoria').map(([, p]) => (p as unknown[])[1])).toEqual(['pedidos', 'ocorrencias']);
  });

  it('o Cliente cancela e a Ocorrência fica aberta', async () => {
    const b = banco('PAGO', { aberta: true });
    const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(b.m));
    b.query.mockImplementationOnce(async () => [{ cliente_id: 'cli-1' }]);
    await new CancelamentoPedidoService(
      { transaction } as unknown as DataSource,
      { obterDetalhe: async () => ({}) } as unknown as ConsultaPedidosService,
      b.estornos,
      { enviar: async () => true } as unknown as EnvioEstornosJob,
    ).cancelarPeloCliente('cli-1', PEDIDO);
    expect(b.achar('UPDATE ocorrencias')).toBeUndefined();
  });

  it('Pedido já Cancelado: o Administrador não toca na Ocorrência (a resolução fecha depois)', async () => {
    const b = banco('CANCELADO', { aberta: true });
    await servico(b).cancelarPeloAdmin(ADMIN, PEDIDO, 'Fraude suspeita');
    expect(b.achar('UPDATE ocorrencias')).toBeUndefined();
  });
});
