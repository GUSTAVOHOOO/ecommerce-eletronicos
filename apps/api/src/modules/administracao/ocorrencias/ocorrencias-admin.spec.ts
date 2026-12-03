import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../../common/auth/acesso.js';
import { correlationIdStorage, type RequestContexto } from '../../../common/context/correlation-id.context.js';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import type { EnvioEstornosJob } from '../../pagamentos/envio-estornos.job.js';
import type { EstornosService } from '../../pagamentos/estornos.service.js';
import type { StatusPedido } from '../../pedidos/transicao-pedido.js';
import { OcorrenciasAdminController } from './ocorrencias-admin.controller.js';
import { OcorrenciasAdminService } from './ocorrencias-admin.service.js';

const OC = '019a0e10-2222-7000-8000-000000000002';
const PEDIDO = '019a0e10-1111-7000-8000-000000000001';
const ADMIN = 'admin-1';
const agora = new Date('2026-01-02T03:04:05Z');
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;
const sessao = { usuarioId: ADMIN, papel: 'ADMINISTRADOR' } as never;

const linhaSaida = (status: 'ABERTA' | 'RESOLVIDA') => ({
  id: OC,
  pedidoId: PEDIDO,
  numeroPedido: '100001',
  tipo: 'AVARIA',
  descricao: 'Caixa amassada',
  status,
  abertaPorId: 'op-1',
  abertaPorNome: 'Operador',
  resolucao: status === 'ABERTA' ? null : 'SEPARACAO_LIBERADA',
  observacaoResolucao: null,
  resolvidaPorId: null,
  resolvidaPorNome: null,
  resolvidaEm: status === 'ABERTA' ? null : agora,
  criadoEm: agora,
});

function fixture(
  opcoes: { status?: StatusPedido; existe?: boolean; aberta?: boolean; aprovados?: string[]; lista?: unknown[] } = {},
) {
  const ordem: string[] = [];
  const pedido = { id: PEDIDO, numero: '100001', status: opcoes.status ?? 'EM_SEPARACAO', cliente_id: 'cli-1' };
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.includes('SELECT pedido_id FROM ocorrencias')) return opcoes.existe === false ? [] : [{ pedido_id: PEDIDO }];
    if (sql.includes('FROM pedidos WHERE id = $1 FOR UPDATE')) return [pedido];
    if (sql.includes('UPDATE ocorrencias')) return opcoes.aberta === false ? [] : [{ id: OC }];
    if (sql.includes('SELECT resolucao, resolvida_em FROM ocorrencias'))
      return [{ resolucao: 'PEDIDO_CANCELADO', resolvida_em: agora }];
    if (sql.includes("status = 'APROVADO'")) return (opcoes.aprovados ?? []).map((id) => ({ id }));
    if (sql.includes('FROM itens_pedido')) return [{ produto_id: 'prod-1', quantidade: 2 }];
    if (sql.includes('UPDATE produtos')) return [{ estoque: 7 }];
    if (sql.includes('count(*)')) return [{ total: 41 }];
    if (sql.includes('FROM ocorrencias o')) return opcoes.lista ?? [linhaSaida('RESOLVIDA')];
    return [];
  });
  const m = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => {
    const r = await fn(m);
    ordem.push('commit');
    return r;
  });
  const solicitar = jest.fn(async (_m: EntityManager, e: { pagamentoId: string }) => ({ id: `est-${e.pagamentoId}` }));
  const enviar = jest.fn(async (id: string) => {
    ordem.push(`enviar:${id}`);
    return true;
  });
  const service = new OcorrenciasAdminService(
    { transaction, query } as unknown as DataSource,
    { solicitar } as unknown as EstornosService,
    { enviar } as unknown as EnvioEstornosJob,
  );
  const sqls = () => query.mock.calls.map(([sql]) => sql);
  const achar = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho));
  const todas = (trecho: string) => query.mock.calls.filter(([sql]) => sql.includes(trecho));
  return { service, query, transaction, solicitar, enviar, ordem, sqls, achar, todas, ctrl: new OcorrenciasAdminController(service) };
}

async function erro(p: Promise<unknown>) {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ProblemaException);
  return e as ProblemaException;
}

const liberar = { resolucao: 'SEPARACAO_LIBERADA', observacao: '  Estoque conferido, separar  ' };
const cancelar = { resolucao: 'PEDIDO_CANCELADO', observacao: 'Avaria sem reposição' };

describe('rotas de Ocorrências do painel', () => {
  it('as três operações são só do Administrador', () => {
    for (const metodo of ['listar', 'detalhar', 'resolver'] as const)
      expect(Reflect.getMetadata(PAPEIS, OcorrenciasAdminController.prototype[metodo])).toEqual(['ADMINISTRADOR']);
  });
});

describe('resolver Ocorrência (UC-ADM-09)', () => {
  it.each([undefined, {}, { resolucao: 'OUTRA', observacao: 'Texto ok' }, { ...liberar, observacao: '    ' }, { ...liberar, extra: 1 }])(
    'corpo %j: 400 sem tocar no banco (RNF-SEG-03)',
    async (corpo) => {
      const f = fixture();
      const e = await erro(f.ctrl.resolver(sessao, OC, corpo));
      expect(e.getStatus()).toBe(400);
      expect(e.codigo).toBe('VALIDACAO_ENTRADA');
      expect(f.transaction).not.toHaveBeenCalled();
    },
  );

  it('trava o Pedido antes da Ocorrência e resolve só a ABERTA por CTE (decisão 5, R1)', async () => {
    const f = fixture();
    await f.ctrl.resolver(sessao, OC, liberar);
    expect(f.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
    const sqls = f.sqls();
    const trava = sqls.findIndex((s) => s.includes('FROM pedidos WHERE id = $1 FOR UPDATE'));
    const update = sqls.findIndex((s) => s.includes('UPDATE ocorrencias'));
    expect(sqls.findIndex((s) => s.includes('FOR UPDATE'))).toBe(trava);
    expect(trava).toBeGreaterThanOrEqual(0);
    expect(update).toBeGreaterThan(trava);
    expect(sqls[update]).toMatch(/^WITH \w+ AS \(UPDATE ocorrencias .* WHERE id = \$1 AND status = 'ABERTA' RETURNING id\) SELECT/s);
    expect(f.achar('UPDATE ocorrencias')?.[1]).toEqual([OC, 'SEPARACAO_LIBERADA', 'Estoque conferido, separar', ADMIN]);
  });

  it('liberar: linha no Histórico com o mesmo Status, autor ADMINISTRADOR e a observação; Status não muda', async () => {
    const f = fixture({ status: 'PAGO' });
    const saida = await f.ctrl.resolver(sessao, OC, liberar);
    expect(f.achar('INSERT INTO historico_pedido')?.[1]).toEqual([PEDIDO, 'PAGO', ADMIN, 'Estoque conferido, separar']);
    expect(f.achar('INSERT INTO historico_pedido')?.[0]).toMatch(/VALUES \(\$1, \$2, \$2, \$3, 'ADMINISTRADOR', \$4\)/);
    expect(f.achar('UPDATE pedidos')).toBeUndefined();
    expect(f.achar('outbox_eventos')).toBeUndefined();
    expect(f.solicitar).not.toHaveBeenCalled();
    expect(saida).toEqual(expect.objectContaining({ id: OC, numeroPedido: 100001, resolvidaEm: agora.toISOString() }));
  });

  it('liberar num Pedido já Cancelado: 409 TRANSICAO_INVALIDA, sem linha no Histórico', async () => {
    const f = fixture({ status: 'CANCELADO' });
    const e = await erro(f.ctrl.resolver(sessao, OC, liberar));
    expect(e.getStatus()).toBe(409);
    expect(e.codigo).toBe('TRANSICAO_INVALIDA');
    expect(f.achar('INSERT INTO historico_pedido')).toBeUndefined();
  });

  it('cancelar: cancela pela função extraída com o motivo, pede Estorno e o envia depois do commit (3a)', async () => {
    const f = fixture({ status: 'EM_SEPARACAO', aprovados: ['pag-1'] });
    await f.ctrl.resolver(sessao, OC, cancelar);
    expect(f.achar('INSERT INTO historico_pedido')?.[1]).toEqual([
      PEDIDO,
      'EM_SEPARACAO',
      'CANCELADO',
      ADMIN,
      'ADMINISTRADOR',
      'Avaria sem reposição',
    ]);
    expect(f.achar('UPDATE pedidos SET status')?.[1]).toEqual([PEDIDO, 'CANCELADO', 'Avaria sem reposição']);
    expect(f.achar('INSERT INTO movimentacoes_estoque')).toBeDefined();
    expect(f.solicitar.mock.calls[0]?.[1]).toEqual({ pagamentoId: 'pag-1', motivo: 'Avaria sem reposição', solicitadoPorId: ADMIN });
    // A Ocorrência foi resolvida antes do cancelamento: a regra P1 não a resolve de novo.
    expect(f.todas('UPDATE ocorrencias')).toHaveLength(1);
    expect(f.ordem).toEqual(['commit', 'enviar:est-pag-1']);
  });

  it('cancelar com o Pedido já Cancelado pelo Cliente: só fecha a Ocorrência (P1)', async () => {
    const f = fixture({ status: 'CANCELADO', aprovados: ['pag-1'] });
    await f.ctrl.resolver(sessao, OC, cancelar);
    expect(f.achar('UPDATE ocorrencias')?.[1]).toEqual([OC, 'PEDIDO_CANCELADO', 'Avaria sem reposição', ADMIN]);
    expect(f.achar('INSERT INTO historico_pedido')).toBeUndefined();
    expect(f.achar('UPDATE pedidos')).toBeUndefined();
    expect(f.solicitar).not.toHaveBeenCalled();
    expect(f.enviar).not.toHaveBeenCalled();
  });

  it.each<StatusPedido>(['ENVIADO', 'ENTREGUE'])('cancelar com Pedido %s: 409 do contrato', async (status) => {
    const f = fixture({ status });
    const e = await erro(f.ctrl.resolver(sessao, OC, cancelar));
    expect(e.getStatus()).toBe(409);
    expect(e.codigo).toBe('TRANSICAO_INVALIDA');
  });

  it('já resolvida: 409 OCORRENCIA_JA_RESOLVIDA com a decisão já tomada, sem outra escrita (4a)', async () => {
    const f = fixture({ aberta: false });
    const e = await erro(f.ctrl.resolver(sessao, OC, liberar));
    expect(e.getStatus()).toBe(409);
    expect(e.codigo).toBe('OCORRENCIA_JA_RESOLVIDA');
    expect(e.extensoes).toEqual({ resolucao: 'PEDIDO_CANCELADO', resolvidaEm: agora.toISOString() });
    expect(f.achar('INSERT INTO historico_pedido')).toBeUndefined();
    expect(f.achar('INSERT INTO auditoria')).toBeUndefined();
  });

  it('Ocorrência inexistente ou id malformado: 404', async () => {
    const f = fixture({ existe: false });
    expect((await erro(f.ctrl.resolver(sessao, OC, liberar))).getStatus()).toBe(404);
    expect(f.achar('FOR UPDATE')).toBeUndefined();
    const g = fixture();
    expect((await erro(g.ctrl.resolver(sessao, 'nao-e-uuid', liberar))).getStatus()).toBe(404);
    expect(g.transaction).not.toHaveBeenCalled();
  });

  it('liberar audita ALTERACAO em ocorrencias na mesma transação (RF-ADM-14)', async () => {
    const f = fixture();
    const ctx: RequestContexto = { correlationId: 'corr-1', usuarioId: ADMIN };
    await correlationIdStorage.run(ctx, () => f.ctrl.resolver(sessao, OC, liberar));
    const auditorias = f.todas('INSERT INTO auditoria');
    expect(auditorias).toHaveLength(1);
    expect(auditorias[0]?.[1]).toEqual([
      ADMIN,
      'ocorrencias',
      OC,
      'ALTERACAO',
      JSON.stringify({ status: 'ABERTA', resolucao: null, observacaoResolucao: null }),
      JSON.stringify({ status: 'RESOLVIDA', resolucao: 'SEPARACAO_LIBERADA', observacaoResolucao: 'Estoque conferido, separar' }),
      'corr-1',
    ]);
    expect(ctx.auditorias).toBe(1);
  });

  it('cancelar audita a Ocorrência e o Pedido, como o adminCancelarPedido', async () => {
    const f = fixture({ status: 'PAGO' });
    await correlationIdStorage.run({ correlationId: 'corr-2', usuarioId: ADMIN }, () => f.ctrl.resolver(sessao, OC, cancelar));
    const auditorias = f.todas('INSERT INTO auditoria').map(([, p]) => (p as unknown[]).slice(1, 6));
    expect(auditorias).toEqual([
      [
        'ocorrencias',
        OC,
        'ALTERACAO',
        JSON.stringify({ status: 'ABERTA', resolucao: null, observacaoResolucao: null }),
        JSON.stringify({ status: 'RESOLVIDA', resolucao: 'PEDIDO_CANCELADO', observacaoResolucao: 'Avaria sem reposição' }),
      ],
      [
        'pedidos',
        PEDIDO,
        'ALTERACAO',
        JSON.stringify({ status: 'PAGO' }),
        JSON.stringify({ status: 'CANCELADO', motivo: 'Avaria sem reposição' }),
      ],
    ]);
  });
});

describe('listar e detalhar Ocorrências', () => {
  it('filtros do contrato, paginação e ordem determinística numa leitura só', async () => {
    const f = fixture();
    const saida = await f.ctrl.listar({ status: 'ABERTA', tipo: 'AVARIA', pedidoId: PEDIDO, page: '3', size: '10' });
    expect(f.transaction).toHaveBeenCalledWith('REPEATABLE READ', expect.any(Function));
    const [sql, params] = f.achar('FROM ocorrencias o') ?? [];
    expect(sql).toMatch(/ORDER BY o\.criado_em DESC, o\.id DESC\s+LIMIT \$4::int OFFSET \$5::bigint$/);
    expect(params).toEqual(['ABERTA', 'AVARIA', PEDIDO, 10, 20]);
    expect(f.achar('count(*)')?.[1]).toEqual(['ABERTA', 'AVARIA', PEDIDO]);
    expect(saida).toEqual({
      itens: [expect.objectContaining({ id: OC, numeroPedido: 100001, criadoEm: agora.toISOString() })],
      page: 3,
      size: 10,
      total: 41,
    });
  });

  it('sem filtro: página 1 de 20, nulos nos filtros', async () => {
    const f = fixture();
    await f.ctrl.listar({});
    expect(f.achar('FROM ocorrencias o')?.[1]).toEqual([null, null, null, 20, 0]);
  });

  it.each([{ size: '51' }, { page: '0' }, { status: 'FECHADA' }, { tipo: 'X' }, { pedidoId: 'abc' }, { periodo: 'hoje' }])(
    'query %j: 400',
    async (q) => {
      const f = fixture();
      expect((await erro(f.ctrl.listar(q))).getStatus()).toBe(400);
      expect(f.transaction).not.toHaveBeenCalled();
    },
  );

  it('detalhe com tipo, descrição, quem abriu e o Pedido; inexistente é 404', async () => {
    const f = fixture({ lista: [linhaSaida('ABERTA')] });
    const saida = await f.ctrl.detalhar(OC);
    expect(f.achar('FROM ocorrencias o')?.[1]).toEqual([OC]);
    expect(saida).toEqual(
      expect.objectContaining({ tipo: 'AVARIA', descricao: 'Caixa amassada', abertaPorNome: 'Operador', pedidoId: PEDIDO, resolvidaEm: null }),
    );
    expect((await erro(fixture({ lista: [] }).ctrl.detalhar(OC))).getStatus()).toBe(404);
    expect((await erro(fixture().ctrl.detalhar('x'))).getStatus()).toBe(404);
  });
});
