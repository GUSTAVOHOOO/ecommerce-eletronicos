import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../../common/auth/acesso.js';
import { ProblemaException } from '../../../common/errors/problema.exception.js';
import { ConsultaPedidosService } from '../../pedidos/consulta-pedidos.service.js';
import { PedidosAdminController } from './pedidos-admin.controller.js';
import { PedidosAdminService } from './pedidos-admin.service.js';

const PEDIDO = '019a0e10-1111-7000-8000-000000000001';
const quando = new Date('2026-01-02T03:04:05Z');
/** Segunda-feira, 10h em São Paulo. */
const SEGUNDA = new Date('2026-01-12T13:00:00Z');
type Query = (sql: string, params?: unknown[]) => Promise<unknown[]>;

function fixture(opcoes: { existe?: boolean; anonimizado?: boolean; temEstornoComFalha?: boolean } = {}) {
  const cliente = opcoes.anonimizado
    ? { id: 'cli-1', nome: 'Cliente', email: null, anonimizado: true }
    : { id: 'cli-1', nome: 'Ana', email: 'ana@exemplo.test', anonimizado: false };
  const query = jest.fn<Query>().mockImplementation(async (sql) => {
    if (sql.startsWith('SET TRANSACTION')) return [];
    if (sql.startsWith('SELECT p.cliente_id')) return opcoes.existe === false ? [] : [{ cliente_id: 'cli-1', atrasado: true }];
    if (sql.includes('FROM usuarios WHERE id = $1')) return [cliente];
    if (sql.startsWith('SELECT e.id, e.pagamento_id'))
      return [{ id: 'est-1', pagamentoId: 'pg-2', valorCentavos: '1000', status: 'FALHOU', motivo: 'x', concluidoEm: null, criadoEm: quando }];
    if (sql.startsWith('SELECT id, pedido_id AS "pedidoId"'))
      return ['RECUSADO', 'APROVADO'].map((status, i) => ({
        id: `pg-${i + 1}`,
        status,
        valorCentavos: '1000',
        expiraEm: null,
        aprovadoEm: null,
        criadoEm: quando,
      }));
    if (sql.includes('FROM itens_pedido WHERE') || sql.includes('FROM historico_pedido') || sql.includes('FROM ocorrencias o JOIN'))
      return [];
    if (sql.startsWith('SELECT count(*)')) return [{ total: 21 }];
    if (sql.includes('FROM pedidos WHERE id = $1'))
      return [
        {
          id: PEDIDO,
          numero: '100001',
          status: 'PAGO',
          subtotalCentavos: '1000',
          descontoCupomCentavos: '0',
          freteCentavos: '0',
          totalCentavos: '1000',
          prazoPagamentoEm: quando,
          pagoEm: quando,
          enviadoEm: null,
          entregueEm: null,
          canceladoEm: null,
          criadoEm: quando,
        },
      ];
    return [
      {
        id: PEDIDO,
        numero: '100001',
        status: 'PAGO',
        clienteId: 'cli-1',
        clienteNome: cliente.nome,
        totalCentavos: '1000',
        atrasado: true,
        temOcorrenciaAberta: true,
        temEstornoComFalha: opcoes.temEstornoComFalha ?? true,
        criadoEm: quando,
        pagoEm: quando,
      },
    ];
  });
  const m = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(m));
  const banco = { transaction } as unknown as DataSource;
  const service = new PedidosAdminService(banco, new ConsultaPedidosService(banco));
  const sqls = () => query.mock.calls.map(([sql]) => sql);
  const chamada = (trecho: string) => query.mock.calls.find(([sql]) => sql.includes(trecho))!;
  return { service, controller: new PedidosAdminController(service), transaction, sqls, chamada };
}

describe('PedidosAdminService.listar', () => {
  it('manda todos os filtros por parâmetro, sem concatenar a entrada no SQL', async () => {
    const f = fixture();
    const entrada = "x'; DROP TABLE pedidos;--";
    await f.controller.listar({
      status: 'PAGO',
      criadoDe: '2026-01-01T00:00:00Z',
      criadoAte: '2026-01-31T23:59:59-03:00',
      clienteBusca: entrada,
      numero: '100001',
      atrasado: 'true',
      ocorrenciaAberta: 'false',
      estornoComFalha: 'true',
      page: '2',
      size: '10',
    });
    expect(f.sqls().join('\n')).not.toContain('DROP');
    const [, params] = f.chamada('LIMIT $11');
    expect(f.chamada('LIMIT $11')[0]).toContain('OFFSET $12::bigint');
    expect(f.chamada('LIMIT $11')[0]).toContain('EXISTS (SELECT 1 FROM estornos e JOIN pagamentos pg ON pg.id = e.pagamento_id WHERE pg.pedido_id = p.id AND e.status = \'FALHOU\') AS "temEstornoComFalha"');
    expect(params!.slice(1)).toEqual([
      'PAGO',
      '2026-01-01T00:00:00Z',
      '2026-01-31T23:59:59-03:00',
      entrada,
      null,
      '100001',
      true,
      false,
      true,
      10,
      10,
    ]);
    expect(f.chamada('SELECT count(*)')[1]).toEqual(params!.slice(0, 10));
  });

  it.each([
    [' 123.456.789-09 ', ['123.456.789-09', '12345678909']],
    ['ana2', ['ana2', null]],
    ['...', ['...', null]],
    ['   ', [null, null]],
  ])('busca por Cliente %j: CPF só quando a entrada é numérica', async (clienteBusca, esperado) => {
    const f = fixture();
    await f.controller.listar({ clienteBusca });
    expect(f.chamada('LIMIT $11')[1]!.slice(4, 6)).toEqual(esperado);
  });

  it('atraso pula o fim de semana: na segunda às 10h o limite é a quinta às 10h (RN-LOG-06)', async () => {
    const f = fixture();
    await f.service.listar({ atrasado: true, page: 1, size: 20 }, SEGUNDA);
    const [sql, params] = f.chamada('LIMIT $11');
    expect(params![0]).toEqual(new Date('2026-01-08T13:00:00Z'));
    expect(sql).toContain("p.status IN ('PAGO', 'EM_SEPARACAO') AND p.pago_em < $1::timestamptz");
  });

  it('devolve a página com uma consulta e a contagem, somente leitura', async () => {
    const f = fixture();
    const r = await f.service.listar({ page: 1, size: 20 });
    expect(r).toEqual({
      itens: [
        {
          id: PEDIDO,
          numero: 100001,
          status: 'PAGO',
          clienteId: 'cli-1',
          clienteNome: 'Ana',
          totalCentavos: 1000,
          atrasado: true,
          temOcorrenciaAberta: true,
          temEstornoComFalha: true,
          criadoEm: quando.toISOString(),
          pagoEm: quando.toISOString(),
        },
      ],
      page: 1,
      size: 20,
      total: 21,
    });
    expect(f.sqls()).toHaveLength(3);
    expect(f.sqls()[0]).toBe('SET TRANSACTION READ ONLY');
    expect(f.sqls()[1]).toContain("CASE WHEN u.anonimizado_em IS NULL THEN u.nome ELSE 'Cliente' END");
  });

  it.each([
    ['true', true],
    ['false', false],
    [undefined, null],
  ] as const)('filtra estorno com falha %s no controller e na página/contagem', async (valor, esperado) => {
    const f = fixture({ temEstornoComFalha: false });
    await f.controller.listar(valor === undefined ? {} : { estornoComFalha: valor });
    expect(f.chamada('LIMIT $11')[1]![9]).toBe(esperado);
    expect(f.chamada('SELECT count(*)')[1]![9]).toBe(esperado);
    expect(f.chamada('LIMIT $11')[0]).toContain("AND ($10::boolean IS NULL OR EXISTS (SELECT 1 FROM estornos e JOIN pagamentos pg ON pg.id = e.pagamento_id WHERE pg.pedido_id = p.id AND e.status = 'FALHOU') = $10::boolean)");
  });

  it.each([[true], [false]])('retorna temEstornoComFalha=%s', async (temEstornoComFalha) => {
    const f = fixture({ temEstornoComFalha });
    const r = await f.controller.listar({});
    expect(r.itens[0]?.temEstornoComFalha).toBe(temEstornoComFalha);
  });

  it.each([
    { extra: '1' },
    { status: 'OUTRO' },
    { criadoDe: '2026-01-01' },
    { numero: '0' },
    { numero: '9223372036854775808' },
    { clienteBusca: 'a'.repeat(121) },
    { atrasado: '1' },
    { estornoComFalha: '1' },
    { size: '51' },
  ])('recusa com 400 a consulta %j', async (consulta) => {
    const f = fixture();
    await expect((async () => f.controller.listar(consulta))()).rejects.toMatchObject({ status: 400 });
    expect(f.transaction).not.toHaveBeenCalled();
  });
});

describe('PedidosAdminService.detalhar', () => {
  it('traz a tentativa recusada, o Estorno FALHOU (D-57), o Cliente e o atraso', async () => {
    const f = fixture();
    const r = await f.service.detalhar(PEDIDO, SEGUNDA);
    expect(r.pagamentos.map((p) => p.status)).toEqual(['RECUSADO', 'APROVADO']);
    expect(r.estornos).toEqual([expect.objectContaining({ status: 'FALHOU', valorCentavos: 1000 })]);
    expect(r).toMatchObject({ numero: 100001, atrasado: true, ocorrencias: [], cliente: { nome: 'Ana', anonimizado: false } });
    expect(f.chamada('SELECT p.cliente_id')[1]).toEqual([new Date('2026-01-08T13:00:00Z'), PEDIDO]);
    expect(f.sqls()[0]).toBe('SET TRANSACTION READ ONLY');
    expect(f.sqls().some((s) => /\b(INSERT INTO|UPDATE|DELETE FROM)\b/.test(s))).toBe(false);
  });

  it('Cliente anonimizado aparece como "Cliente", sem e-mail e sem ler o CPF', async () => {
    const f = fixture({ anonimizado: true });
    const r = await f.service.detalhar(PEDIDO);
    expect(r.cliente).toEqual({ id: 'cli-1', nome: 'Cliente', email: null, anonimizado: true });
    const [sql] = f.chamada('FROM usuarios WHERE');
    expect(sql).toContain("CASE WHEN anonimizado_em IS NULL THEN nome ELSE 'Cliente' END AS nome");
    expect(sql).toContain('CASE WHEN anonimizado_em IS NULL THEN email END AS email');
    expect(sql).not.toContain('cpf');
  });

  it.each([
    ['nao-e-uuid', true],
    [PEDIDO, false],
  ])('404 para %s (existe: %s)', async (id, existe) => {
    const erro = await fixture({ existe })
      .service.detalhar(id)
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ProblemaException);
    expect(erro).toMatchObject({ status: 404 });
  });

  it('as duas rotas são só do Administrador', () => {
    for (const metodo of ['listar', 'detalhar'] as const)
      expect(Reflect.getMetadata(PAPEIS, PedidosAdminController.prototype[metodo])).toEqual(['ADMINISTRADOR']);
  });
});
