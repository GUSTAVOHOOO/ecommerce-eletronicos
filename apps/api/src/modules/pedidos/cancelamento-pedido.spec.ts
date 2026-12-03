import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../common/auth/acesso.js';
import { correlationIdStorage, type RequestContexto } from '../../common/context/correlation-id.context.js';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { EnvioEstornosJob } from '../pagamentos/envio-estornos.job.js';
import type { EstornosService } from '../pagamentos/estornos.service.js';
import { AdminCancelamentoPedidoController } from './admin-cancelamento-pedido.controller.js';
import { CancelamentoPedidoController } from './cancelamento-pedido.controller.js';
import { CancelamentoPedidoService } from './cancelamento-pedido.service.js';
import type { ConsultaPedidosService } from './consulta-pedidos.service.js';
import { listarOcorrenciasDoPedido } from './ocorrencias-saida.js';
import type { StatusPedido } from './transicao-pedido.js';

const PEDIDO = '019a0e10-1111-7000-8000-000000000001';
const CLIENTE = 'cliente-1';
const ADMIN = 'admin-1';
const agora = new Date('2026-01-02T03:04:05Z');
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

function fixture(status: StatusPedido | null, opcoes: { dono?: string; aprovados?: string[] } = {}) {
  const ordem: string[] = [];
  const linha = status ? { id: PEDIDO, numero: '100001', status, cliente_id: opcoes.dono ?? CLIENTE } : undefined;
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.includes('FROM pedidos WHERE id = $1 FOR UPDATE')) return linha ? [linha] : [];
    if (sql.includes("status = 'APROVADO'")) return (opcoes.aprovados ?? []).map((id) => ({ id }));
    if (sql.includes('FROM itens_pedido')) return [{ produto_id: 'prod-1', quantidade: 2 }];
    if (sql.includes('UPDATE produtos')) return [{ estoque: 7 }];
    if (sql.includes('FROM usuarios WHERE id')) return [{ id: CLIENTE, nome: 'Ana', email: 'ana@x.com', anonimizado: false }];
    if (sql.includes('FROM ocorrencias')) return [];
    return [];
  });
  const m = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => {
    const r = await fn(m);
    ordem.push('commit');
    return r;
  });
  const obterDetalhe = jest
    .fn<(m: EntityManager, clienteId: string, pedidoId: string) => Promise<unknown>>()
    .mockResolvedValue({ id: PEDIDO, status: 'CANCELADO' });
  const solicitar = jest.fn(async (_m: EntityManager, e: { pagamentoId: string }) => ({ id: `est-${e.pagamentoId}` }));
  const enviar = jest.fn(async (id: string) => {
    ordem.push(`enviar:${id}`);
    return true;
  });
  const service = new CancelamentoPedidoService(
    { transaction } as unknown as DataSource,
    { obterDetalhe } as unknown as ConsultaPedidosService,
    { solicitar } as unknown as EstornosService,
    { enviar } as unknown as EnvioEstornosJob,
  );
  const escritas = () => query.mock.calls.filter(([sql]) => /^\s*(INSERT|UPDATE|DELETE|WITH)/i.test(sql));
  const achar = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho));
  return {
    service,
    query,
    transaction,
    obterDetalhe,
    solicitar,
    enviar,
    ordem,
    escritas,
    achar,
    cliente: new CancelamentoPedidoController(service),
    admin: new AdminCancelamentoPedidoController(service),
  };
}

const sessaoCliente = { usuarioId: CLIENTE, papel: 'CLIENTE' } as never;
const sessaoAdmin = { usuarioId: ADMIN, papel: 'ADMINISTRADOR' } as never;

async function erro(p: Promise<unknown>) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ProblemaException);
  return e as ProblemaException;
}

describe('rotas de cancelamento', () => {
  it('Cliente e Administrador têm rotas próprias; o Operador Logístico não entra (RN-CAN-04, TC-CAN-05)', () => {
    expect(Reflect.getMetadata(PAPEIS, CancelamentoPedidoController.prototype.cancelar)).toEqual(['CLIENTE']);
    expect(Reflect.getMetadata(PAPEIS, AdminCancelamentoPedidoController.prototype.cancelar)).toEqual([
      'ADMINISTRADOR',
    ]);
  });
});

describe('cancelamento pelo Cliente (UC-COM-06)', () => {
  it.each<StatusPedido>(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO'])(
    'de %s: cancela, devolve Estoque e Cupom e cancela Pagamento pendente na transação READ COMMITTED',
    async (status) => {
      const f = fixture(status);
      const saida = await f.cliente.cancelar(sessaoCliente, PEDIDO);
      expect(saida).toEqual({ id: PEDIDO, status: 'CANCELADO' });
      expect(f.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
      expect(f.achar('INSERT INTO historico_pedido')?.[1]).toEqual([PEDIDO, status, 'CANCELADO', CLIENTE, 'CLIENTE', null]);
      expect(f.achar('UPDATE pedidos SET status')?.[1]).toEqual([PEDIDO, 'CANCELADO', null]);
      expect(f.achar('INSERT INTO movimentacoes_estoque')?.[1]).toEqual(
        expect.arrayContaining(['prod-1', 2, 7, PEDIDO]),
      );
      expect(f.achar('UPDATE usos_cupom')?.[1]).toEqual([PEDIDO]);
      const pendentes = f.achar("SET status = 'CANCELADO' WHERE pedido_id = $1 AND status = 'PENDENTE'");
      expect(pendentes?.[1]).toEqual([PEDIDO]);
      expect(f.obterDetalhe).toHaveBeenCalledWith(expect.anything(), CLIENTE, PEDIDO);
    },
  );

  it.each<StatusPedido>(['ENVIADO', 'ENTREGUE'])('de %s: 409 TRANSICAO_INVALIDA sem escrita (RN-CAN-05)', async (s) => {
    const f = fixture(s);
    const e = await erro(f.cliente.cancelar(sessaoCliente, PEDIDO));
    expect(e.getStatus()).toBe(409);
    expect(e.codigo).toBe('TRANSICAO_INVALIDA');
    expect(f.escritas()).toHaveLength(0);
    expect(f.enviar).not.toHaveBeenCalled();
  });

  it('já Cancelado: 200 com o estado atual e nenhuma escrita (UC-COM-06 4b, TC-CAN-03)', async () => {
    const f = fixture('CANCELADO', { aprovados: ['pag-1'] });
    const saida = await f.cliente.cancelar(sessaoCliente, PEDIDO);
    expect(saida).toEqual({ id: PEDIDO, status: 'CANCELADO' });
    expect(f.escritas()).toHaveLength(0);
    expect(f.solicitar).not.toHaveBeenCalled();
    expect(f.enviar).not.toHaveBeenCalled();
  });

  it('Pedido de outro Cliente: 404 conferido sob trava, sem escrita', async () => {
    const f = fixture('PAGO', { dono: 'outro' });
    const e = await erro(f.cliente.cancelar(sessaoCliente, PEDIDO));
    expect(e.getStatus()).toBe(404);
    expect(e.codigo).toBe('RECURSO_NAO_ENCONTRADO');
    expect(f.query.mock.calls[0]?.[0]).toMatch(/FOR UPDATE$/);
    expect(f.escritas()).toHaveLength(0);
  });

  it('Pedido inexistente ou id malformado: 404', async () => {
    expect((await erro(fixture(null).cliente.cancelar(sessaoCliente, PEDIDO))).getStatus()).toBe(404);
    const f = fixture('PAGO');
    expect((await erro(f.cliente.cancelar(sessaoCliente, 'nao-e-uuid'))).getStatus()).toBe(404);
    expect(f.query).not.toHaveBeenCalled();
  });

  it('pede Estorno só dos Pagamentos APROVADO e os envia depois do commit (RN-CAN-03)', async () => {
    const f = fixture('PAGO', { aprovados: ['pag-1', 'pag-2'] });
    await f.cliente.cancelar(sessaoCliente, PEDIDO);
    expect(f.achar("status = 'APROVADO'")?.[1]).toEqual([PEDIDO]);
    expect(f.solicitar.mock.calls.map(([, e]) => e)).toEqual([
      { pagamentoId: 'pag-1', motivo: 'Cancelamento pelo Cliente', solicitadoPorId: CLIENTE },
      { pagamentoId: 'pag-2', motivo: 'Cancelamento pelo Cliente', solicitadoPorId: CLIENTE },
    ]);
    expect(f.ordem).toEqual(['commit', 'enviar:est-pag-1', 'enviar:est-pag-2']);
  });

  it('sem Pagamento aprovado não pede Estorno', async () => {
    const f = fixture('AGUARDANDO_PAGAMENTO');
    await f.cliente.cancelar(sessaoCliente, PEDIDO);
    expect(f.solicitar).not.toHaveBeenCalled();
    expect(f.ordem).toEqual(['commit']);
  });

  it('falha no meio: nada é enviado ao Gateway', async () => {
    const f = fixture('PAGO', { aprovados: ['pag-1'] });
    f.obterDetalhe.mockRejectedValueOnce(new Error('falha'));
    await expect(f.cliente.cancelar(sessaoCliente, PEDIDO)).rejects.toThrow('falha');
    expect(f.enviar).not.toHaveBeenCalled();
  });
});

describe('cancelamento pelo Administrador (UC-ADM-08)', () => {
  it.each([undefined, {}, { motivo: '' }, { motivo: '      ' }, { motivo: 'abc' }, { motivo: 'Motivo ok', extra: 1 }])(
    'corpo %j: 400 VALIDACAO_ENTRADA sem tocar no banco (RN-CAN-02)',
    async (corpo) => {
      const f = fixture('PAGO');
      const e = await erro(f.admin.cancelar(sessaoAdmin, PEDIDO, corpo));
      expect(e.getStatus()).toBe(400);
      expect(e.codigo).toBe('VALIDACAO_ENTRADA');
      expect(f.transaction).not.toHaveBeenCalled();
    },
  );

  it('cancela Pedido de qualquer Cliente com o motivo no Histórico, em motivo_cancelamento e no Estorno', async () => {
    const f = fixture('EM_SEPARACAO', { dono: 'outro-cliente', aprovados: ['pag-1'] });
    const saida = await f.admin.cancelar(sessaoAdmin, PEDIDO, { motivo: '  Fraude suspeita  ' });
    expect(f.achar('INSERT INTO historico_pedido')?.[1]).toEqual([
      PEDIDO,
      'EM_SEPARACAO',
      'CANCELADO',
      ADMIN,
      'ADMINISTRADOR',
      'Fraude suspeita',
    ]);
    expect(f.achar('UPDATE pedidos SET status')?.[1]).toEqual([PEDIDO, 'CANCELADO', 'Fraude suspeita']);
    expect(f.solicitar.mock.calls[0]?.[1]).toEqual({
      pagamentoId: 'pag-1',
      motivo: 'Fraude suspeita',
      solicitadoPorId: ADMIN,
    });
    expect(f.obterDetalhe).toHaveBeenCalledWith(expect.anything(), 'outro-cliente', PEDIDO);
    expect(f.achar('FROM usuarios WHERE id')?.[1]).toEqual(['outro-cliente']);
    expect(saida).toEqual({
      id: PEDIDO,
      status: 'CANCELADO',
      cliente: { id: CLIENTE, nome: 'Ana', email: 'ana@x.com', anonimizado: false },
      atrasado: false,
      ocorrencias: [],
    });
    expect(f.ordem).toEqual(['commit', 'enviar:est-pag-1']);
  });

  it('grava auditoria ALTERACAO em pedidos na mesma transação, com autor e correlationId do contexto (RF-ADM-14)', async () => {
    const f = fixture('PAGO', { aprovados: ['pag-1'] });
    const ctx: RequestContexto = { correlationId: 'corr-1', usuarioId: ADMIN };
    await correlationIdStorage.run(ctx, () => f.admin.cancelar(sessaoAdmin, PEDIDO, { motivo: 'Fraude suspeita' }));
    const insercoes = f.query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO auditoria'));
    expect(insercoes).toHaveLength(1);
    expect(insercoes[0]?.[1]).toEqual([
      ADMIN,
      'pedidos',
      PEDIDO,
      'ALTERACAO',
      JSON.stringify({ status: 'PAGO' }),
      JSON.stringify({ status: 'CANCELADO', motivo: 'Fraude suspeita' }),
      'corr-1',
    ]);
    // Dentro da transação: antes do commit e do envio dos Estornos.
    expect(f.ordem).toEqual(['commit', 'enviar:est-pag-1']);
    expect(f.transaction).toHaveBeenCalledTimes(1);
    expect(ctx.auditorias).toBe(1);
  });

  it('cancelamento pelo Cliente não grava auditoria', async () => {
    const f = fixture('PAGO');
    await f.cliente.cancelar(sessaoCliente, PEDIDO);
    expect(f.achar('INSERT INTO auditoria')).toBeUndefined();
  });

  it.each<StatusPedido>(['ENVIADO', 'ENTREGUE'])('de %s: 409 sem escrita', async (s) => {
    const f = fixture(s);
    const e = await erro(f.admin.cancelar(sessaoAdmin, PEDIDO, { motivo: 'Motivo válido' }));
    expect(e.getStatus()).toBe(409);
    expect(f.escritas()).toHaveLength(0);
  });

  it('já Cancelado: 200 sem escrita; inexistente: 404', async () => {
    const f = fixture('CANCELADO');
    await f.admin.cancelar(sessaoAdmin, PEDIDO, { motivo: 'Motivo válido' });
    expect(f.escritas()).toHaveLength(0);
    const g = fixture(null);
    expect((await erro(g.admin.cancelar(sessaoAdmin, PEDIDO, { motivo: 'Motivo válido' }))).getStatus()).toBe(404);
  });
});

describe('listarOcorrenciasDoPedido', () => {
  it('lê do Pedido em ordem determinística com os nomes e converte número e datas', async () => {
    const query = jest.fn<Query>().mockResolvedValue([
      {
        id: 'oc-1',
        pedidoId: PEDIDO,
        numeroPedido: '100001',
        tipo: 'AVARIA',
        descricao: 'Caixa amassada',
        status: 'RESOLVIDA',
        abertaPorId: 'op-1',
        abertaPorNome: 'Operador',
        resolucao: 'PEDIDO_CANCELADO',
        observacaoResolucao: null,
        resolvidaPorId: ADMIN,
        resolvidaPorNome: 'Admin',
        resolvidaEm: agora,
        criadoEm: '2026-01-01T00:00:00Z',
      },
    ]);
    const r = await listarOcorrenciasDoPedido({ query } as unknown as EntityManager, PEDIDO);
    const [sql, params] = query.mock.calls[0] ?? [];
    expect(params).toEqual([PEDIDO]);
    expect(sql).toMatch(/WHERE o\.pedido_id = \$1 ORDER BY o\.criado_em ASC, o\.id ASC$/);
    expect(sql).toMatch(/LEFT JOIN usuarios/);
    expect(r).toEqual([
      expect.objectContaining({
        numeroPedido: 100001,
        resolvidaEm: agora.toISOString(),
        criadoEm: '2026-01-01T00:00:00.000Z',
      }),
    ]);
  });

  it('Ocorrência aberta mantém resolvidaEm nulo', async () => {
    const query = jest.fn<Query>().mockResolvedValue([
      { id: 'oc-2', numeroPedido: '7', status: 'ABERTA', resolvidaEm: null, criadoEm: agora },
    ]);
    const [o] = await listarOcorrenciasDoPedido({ query } as unknown as EntityManager, PEDIDO);
    expect(o?.resolvidaEm).toBeNull();
  });
});
