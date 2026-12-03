import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../common/auth/acesso.js';
import { ConsultaPedidosService } from '../pedidos/consulta-pedidos.service.js';
import { OperacaoPedidosController } from './operacao-pedidos.controller.js';
import { OperacaoPedidosService } from './operacao-pedidos.service.js';

const id = '019a0e10-1111-7000-8000-000000000001';
const agora = new Date('2026-11-30T13:00:00Z'); // segunda 10h em SP: limite = quinta 26/11 10h SP
const limite = new Date('2026-11-26T13:00:00Z');

function fixture(pedido: Record<string, unknown> | null = {}) {
  const query = jest
    .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
    .mockImplementation(async (sql) => {
      if (sql === 'SET TRANSACTION READ ONLY') return [];
      if (sql.startsWith('SELECT count(*)')) return [{ total: 7 }];
      if (sql.includes('FROM pedidos p WHERE p.id'))
        return pedido === null
          ? []
          : [
              {
                id,
                numero: '100001',
                status: 'EM_SEPARACAO',
                atrasado: true,
                pagoEm: new Date('2026-11-20T12:00:00Z'),
                enviadoEm: null,
                entregueEm: null,
                prazoEntregaDiasUteis: 3,
                transportadora: null,
                codigoRastreio: null,
                enderecoEntrega: { destinatario: 'Ana' },
                ...pedido,
              },
            ];
      if (sql.includes('FROM pedidos p'))
        return [
          {
            id,
            numero: '100001',
            status: 'PAGO',
            pagoEm: new Date('2026-11-20T12:00:00Z'),
            enviadoEm: null,
            totalItens: 3,
            atrasado: true,
            temOcorrenciaAberta: false,
            itens: [{ nomeProduto: 'Fone', quantidade: 2 }, { nomeProduto: 'Cabo', quantidade: 1 }],
            cidade: 'Campinas',
            uf: 'SP',
            cep: '13000-000',
            transportadora: null,
            codigoRastreio: null,
          },
        ];
      if (sql.includes('FROM ocorrencias o JOIN'))
        return ['antiga', 'recente'].map((descricao, n) => ({
          id: descricao,
          descricao,
          numeroPedido: '100001',
          resolvidaEm: null,
          criadoEm: new Date(Date.UTC(2026, 10, 20 + n)),
        }));
      throw new Error(sql);
    });
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) => fn(manager));
  const consulta = {
    obterItens: jest.fn(async () => [{ id: 'item', quantidade: 3 }]),
    obterHistorico: jest.fn(async () => [{ id: 'h' }]),
  };
  return {
    query,
    consulta,
    service: new OperacaoPedidosService(
      { transaction } as unknown as DataSource,
      consulta as unknown as ConsultaPedidosService,
    ),
  };
}

describe('fila do Operador Logístico', () => {
  it('só o operador logístico acessa as duas rotas', () => {
    for (const rota of ['listar', 'detalhar'] as const)
      expect(Reflect.getMetadata(PAPEIS, OperacaoPedidosController.prototype[rota])).toEqual([
        'OPERADOR_LOGISTICO',
      ]);
  });

  it('filtra no SQL com o limite de atraso calculado no app, restringe aos status operacionais e ordena', async () => {
    const f = fixture();
    const r = await f.service.listar({ page: 2, size: 10 }, agora);
    const [sql, params] = f.query.mock.calls[1]!;
    expect(sql).toContain("p.status IN ('PAGO', 'EM_SEPARACAO', 'ENVIADO')");
    expect(sql).not.toContain('AGUARDANDO_PAGAMENTO');
    expect(sql).toMatch(
      /ORDER BY CASE p\.status WHEN 'PAGO' THEN 0 WHEN 'EM_SEPARACAO' THEN 1 ELSE 2 END, p\.pago_em ASC, p\.id ASC/,
    );
    expect(sql).toContain("EXISTS (SELECT 1 FROM ocorrencias o WHERE o.pedido_id = p.id AND o.status = 'ABERTA')");
    expect(sql).toContain('p.entrega_cidade AS cidade, p.entrega_uf AS uf, p.entrega_cep AS cep');
    expect(sql).toContain("jsonb_agg(jsonb_build_object('nomeProduto', i.produto_nome, 'quantidade', i.quantidade) ORDER BY i.criado_em ASC, i.id ASC)");
    expect(params).toEqual([limite, null, null, null, 10, 10]);
    expect(f.query).toHaveBeenCalledTimes(3); // sem N+1: SET, página e total
    expect(r).toEqual({
      itens: [
        {
          id,
          numero: 100001,
          status: 'PAGO',
          pagoEm: '2026-11-20T12:00:00.000Z',
          enviadoEm: null,
          totalItens: 3,
          atrasado: true,
          temOcorrenciaAberta: false,
          itens: [{ nomeProduto: 'Fone', quantidade: 2 }, { nomeProduto: 'Cabo', quantidade: 1 }],
          cidade: 'Campinas',
          uf: 'SP',
          cep: '13000-000',
          transportadora: null,
          codigoRastreio: null,
        },
      ],
      page: 2,
      size: 10,
      total: 7,
    });
  });

  it('repassa status, atrasado e ocorrenciaAberta como parâmetros, também na contagem', async () => {
    const f = fixture();
    await f.service.listar({ status: 'ENVIADO', atrasado: false, ocorrenciaAberta: true, page: 1, size: 20 }, agora);
    expect(f.query.mock.calls[1]![1]).toEqual([limite, 'ENVIADO', false, true, 20, 0]);
    expect(f.query.mock.calls[2]![1]).toEqual([limite, 'ENVIADO', false, true]);
  });

  it('atrasado vale só para Pago ou Em Separação com pago_em antes do limite', async () => {
    const f = fixture();
    await f.service.listar({ page: 1, size: 20 }, agora);
    expect(f.query.mock.calls[1]![0]).toContain(
      "(p.status IN ('PAGO', 'EM_SEPARACAO') AND p.pago_em < $1::timestamptz)",
    );
  });
});

describe('detalhe operacional do Pedido', () => {
  it('reúne itens, histórico, endereço e Ocorrências da mais recente para a mais antiga', async () => {
    const f = fixture();
    const r = await f.service.detalhar(id, agora);
    const [sql, params] = f.query.mock.calls[1]!;
    expect(sql).toContain("p.status IN ('PAGO', 'EM_SEPARACAO', 'ENVIADO')");
    expect(params).toEqual([limite, id]);
    expect(r.numero).toBe(100001);
    expect(r.atrasado).toBe(true);
    expect(r.pagoEm).toBe('2026-11-20T12:00:00.000Z');
    expect(r.itens).toEqual([{ id: 'item', quantidade: 3 }]);
    expect(r.historico).toEqual([{ id: 'h' }]);
    expect(r.enderecoEntrega).toEqual({ destinatario: 'Ana' });
    expect(r.ocorrencias.map((o) => o.id)).toEqual(['recente', 'antiga']);
  });

  it('responde 404 para Pedido fora dos status operacionais ou inexistente', async () => {
    const f = fixture(null);
    await expect(f.service.detalhar(id, agora)).rejects.toMatchObject({ status: 404 });
    expect(f.consulta.obterItens).not.toHaveBeenCalled();
  });

  it('responde 404 sem tocar no banco quando o id não é UUID', async () => {
    const f = fixture();
    await expect(f.service.detalhar('abc', agora)).rejects.toMatchObject({ status: 404 });
    expect(f.query).not.toHaveBeenCalled();
  });
});
