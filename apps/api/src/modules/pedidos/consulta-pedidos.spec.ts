import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { PAPEIS } from '../../common/auth/acesso.js';
import { ConsultaPedidosController } from './consulta-pedidos.controller.js';
import { ConsultaPedidosService } from './consulta-pedidos.service.js';

const id = '019a0e10-1111-7000-8000-000000000001';
const agora = new Date('2026-01-02T03:04:05Z');
function fixture(existe = true, total = '1000') {
  const query = jest
    .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
    .mockImplementation(async (sql) => {
      if (sql === 'SET TRANSACTION READ ONLY') return [];
      if (sql.includes('FROM pedidos WHERE'))
        return existe
          ? [
              {
                id,
                numero: '100001',
                status: 'AGUARDANDO_PAGAMENTO',
                formaPagamento: 'PIX',
                parcelas: 1,
                subtotalCentavos: '1000',
                descontoCupomCentavos: '0',
                cupomCodigo: null,
                freteCentavos: '0',
                freteGratis: true,
                totalCentavos: total,
                pesoTotalGramas: 100,
                regiaoFreteDigito: '0',
                prazoEntregaDiasUteis: 3,
                enderecoEntrega: {
                  destinatario: 'Ana',
                  cep: '01001000',
                  logradouro: 'Rua',
                  numero: '1',
                  complemento: null,
                  bairro: 'Centro',
                  cidade: 'São Paulo',
                  uf: 'SP',
                },
                prazoPagamentoEm: agora,
                pagoEm: null,
                enviadoEm: null,
                entregueEm: null,
                canceladoEm: null,
                motivoCancelamento: null,
                transportadora: null,
                codigoRastreio: null,
                criadoEm: agora,
              },
            ]
          : [];
      if (sql.includes('FROM itens_pedido'))
        return [
          {
            id: 'item',
            produtoId: 'p',
            produtoNome: 'Snapshot',
            produtoMarca: 'Marca',
            quantidade: 1,
            precoUnitarioOriginalCentavos: '1000',
            precoUnitarioCentavos: '1000',
            promocaoId: null,
            descontoCupomCentavos: '0',
            totalCentavos: '1000',
            pesoUnitarioGramas: 100,
          },
        ];
      if (sql.includes('FROM historico_pedido'))
        return [
          {
            id: 'h',
            statusAnterior: null,
            statusNovo: 'AGUARDANDO_PAGAMENTO',
            autorPapel: 'CLIENTE',
            observacao: null,
            criadoEm: agora,
          },
        ];
      if (sql.includes('FROM pagamentos WHERE'))
        return [
          {
            id: 'pg',
            pedidoId: id,
            forma: 'PIX',
            status: 'PENDENTE',
            valorCentavos: '1000',
            parcelas: 1,
            cartaoBandeira: null,
            cartaoUltimos4: null,
            pixCopiaECola: 'pix',
            boletoLinhaDigitavel: null,
            expiraEm: agora,
            motivoRecusa: null,
            aprovadoEm: null,
            criadoEm: agora,
          },
        ];
      if (sql.includes('FROM estornos'))
        return [
          {
            id: 'e',
            pagamentoId: 'pg',
            valorCentavos: '1000',
            status: 'SOLICITADO',
            motivo: 'Motivo',
            concluidoEm: null,
            criadoEm: agora,
          },
        ];
      if (sql.includes('FROM usuarios')) return [{ nome: 'Ana' }];
      throw new Error(sql);
    });
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_isolation: string, fn: (m: EntityManager) => Promise<unknown>) =>
    fn(manager),
  );
  return {
    query,
    manager,
    transaction,
    service: new ConsultaPedidosService({ transaction } as unknown as DataSource),
  };
}

describe('consulta de pedidos', () => {
  it('protege ambas as rotas para cliente', () => {
    expect(Reflect.getMetadata(PAPEIS, ConsultaPedidosController.prototype.detalhar)).toEqual([
      'CLIENTE',
    ]);
    expect(Reflect.getMetadata(PAPEIS, ConsultaPedidosController.prototype.comprovante)).toEqual([
      'CLIENTE',
    ]);
  });
  it('usa snapshot transacional, parâmetros, ordem determinística e converte os valores', async () => {
    const f = fixture();
    const p = await f.service.detalhar('cliente', id);
    expect(f.transaction.mock.calls[0]![0]).toBe('REPEATABLE READ');
    expect(f.query.mock.calls[0]![0]).toBe('SET TRANSACTION READ ONLY');
    expect(f.query.mock.calls[1]![1]).toEqual([id, 'cliente']);
    expect(f.query.mock.calls.slice(2).every(([sql]) => /ORDER BY/.test(sql))).toBe(true);
    expect(p).toMatchObject({
      numero: 100001,
      totalCentavos: 1000,
      criadoEm: agora.toISOString(),
      itens: [{ produtoNome: 'Snapshot', totalCentavos: 1000 }],
      historico: [{ criadoEm: agora.toISOString() }],
      pagamentos: [{ valorCentavos: 1000, expiraEm: agora.toISOString() }],
      estornos: [{ valorCentavos: 1000 }],
    });
    expect(await f.service.obterDetalhe(f.manager, 'cliente', id)).toEqual(p);
  });
  it('não revela pedido alheio ou inexistente e evita consultas subordinadas', async () => {
    const f = fixture(false);
    await expect(f.service.detalhar('outro', id)).rejects.toMatchObject({
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
    });
    expect(f.query).toHaveBeenCalledTimes(2);
    await expect(f.service.comprovante('cliente', 'inválido')).rejects.toMatchObject({
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
    });
  });
  it('gera comprovante apenas com campos do contrato e rejeita BIGINT inseguro', async () => {
    const f = fixture();
    const c = await f.service.comprovante('cliente', id);
    expect(
      f.query.mock.calls.some(([sql]) => /\b(pagamentos|estornos|historico_pedido)\b/.test(sql)),
    ).toBe(false);
    expect(c).toMatchObject({
      clienteNome: 'Ana',
      pedidoId: id,
      totalCentavos: 1000,
      itens: [{ produtoNome: 'Snapshot' }],
      avisoGarantiaLegal: expect.stringContaining('90 dias'),
      avisoDireitoArrependimento: expect.stringContaining('7 dias'),
    });
    expect(Object.keys(c).sort()).toEqual(
      [
        'loja',
        'pedidoId',
        'numero',
        'criadoEm',
        'clienteNome',
        'status',
        'formaPagamento',
        'parcelas',
        'subtotalCentavos',
        'descontoCupomCentavos',
        'cupomCodigo',
        'freteCentavos',
        'totalCentavos',
        'prazoEntregaDiasUteis',
        'enderecoEntrega',
        'itens',
        'avisoGarantiaLegal',
        'avisoDireitoArrependimento',
      ].sort(),
    );
    await expect(
      fixture(true, '9007199254740992').service.detalhar('cliente', id),
    ).rejects.toMatchObject({ status: 500, codigo: 'ERRO_INTERNO' });
  });
});

describe('listagem de Meus Pedidos', () => {
  function listagem(total = 2) {
    const query = jest
      .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
      .mockImplementation(async (sql) => {
        if (sql === 'SET TRANSACTION READ ONLY') return [];
        if (sql.includes('count(*)')) return [{ total }];
        return [
          {
            id,
            numero: '100002',
            status: 'PAGO',
            formaPagamento: 'PIX',
            totalCentavos: '2500',
            totalItens: 3,
            prazoPagamentoEm: agora,
            criadoEm: agora,
          },
        ];
      });
    const transaction = jest.fn(async (_i: string, fn: (m: EntityManager) => Promise<unknown>) =>
      fn({ query } as unknown as EntityManager),
    );
    const service = new ConsultaPedidosService({ transaction } as unknown as DataSource);
    return { query, transaction, service, controller: new ConsultaPedidosController(service) };
  }
  const sessao = { usuarioId: 'cliente' } as never;

  it('registra a listagem para cliente', () => {
    expect(Reflect.getMetadata(PAPEIS, ConsultaPedidosController.prototype.listar)).toEqual(['CLIENTE']);
  });

  it('isola por cliente, ordena, pagina, filtra e mapeia o resumo sem N+1', async () => {
    const f = listagem();
    const r = await f.controller.listar(sessao, { status: 'PAGO', page: '3', size: '10' });
    expect(f.transaction.mock.calls[0]![0]).toBe('REPEATABLE READ');
    const [lista, total] = f.query.mock.calls.slice(1);
    expect(lista![0]).toMatch(/cliente_id = \$1/);
    expect(lista![0]).toMatch(/ORDER BY p\.criado_em DESC, p\.id DESC/);
    expect(lista![1]).toEqual(['cliente', 'PAGO', 10, 20]);
    expect(total![1]).toEqual(['cliente', 'PAGO']);
    expect(f.query).toHaveBeenCalledTimes(3);
    expect(r).toEqual({
      itens: [
        {
          id,
          numero: 100002,
          status: 'PAGO',
          formaPagamento: 'PIX',
          totalCentavos: 2500,
          totalItens: 3,
          prazoPagamentoEm: agora.toISOString(),
          criadoEm: agora.toISOString(),
        },
      ],
      page: 3,
      size: 10,
      total: 2,
    });
  });

  it('usa padrões 1/20 e sem filtro de status', async () => {
    const f = listagem();
    const r = await f.controller.listar(sessao, {});
    expect(f.query.mock.calls[1]![1]).toEqual(['cliente', null, 20, 0]);
    expect(r).toMatchObject({ page: 1, size: 20 });
  });

  it.each([{ size: '0' }, { size: '51' }, { page: '0' }, { status: 'X' }, { outro: '1' }])(
    'rejeita consulta inválida %j com 400 VALIDACAO_ENTRADA',
    (q) => {
      const f = listagem();
      expect(() => f.controller.listar(sessao, q)).toThrow(
        expect.objectContaining({ codigo: 'VALIDACAO_ENTRADA' }) as never,
      );
      expect(f.query).not.toHaveBeenCalled();
    },
  );
});
