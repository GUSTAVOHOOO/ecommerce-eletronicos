import { describe, expect, it, jest } from '@jest/globals';
import type { EntityManager } from 'typeorm';
import { CriacaoPedidoService } from './criacao-pedido.service.js';
import { criarPedidoSchema } from './criacao-pedido.controller.js';
import type { ConsultaPedidosService } from './consulta-pedidos.service.js';
import type { RevisaoPedidoService } from './revisao-pedido.service.js';

const entrada = {
  enderecoEntregaId: 'endereco',
  formaPagamento: 'PIX' as const,
  parcelas: 1,
  cupomCodigo: 'PROMO',
  revisaoHash: 'hash',
};
const item = (produtoId: string) => ({
  produtoId,
  produtoNome: 'Nome',
  produtoMarca: 'Marca',
  quantidade: 2,
  precoUnitarioOriginalCentavos: 1000,
  precoUnitarioCentavos: 1000,
  promocaoId: null,
  descontoCupomCentavos: 100,
  totalCentavos: 1900,
  pesoUnitarioGramas: 100,
});
const valores = {
  revisaoHash: 'hash',
  formaPagamento: 'PIX',
  parcelas: 1,
  subtotalCentavos: 4000,
  descontoCupomCentavos: 200,
  cupomCodigo: 'PROMO',
  freteCentavos: 100,
  freteGratis: false,
  totalCentavos: 3900,
  pesoTotalGramas: 400,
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
  itens: [item('b'), item('a')],
};

function fixture(
  opcoes: {
    hash?: string;
    desconto?: number;
    semEstoque?: boolean;
    cupomEsgotado?: boolean;
    retrato?: object;
    estoqueMinimo?: number;
  } = {},
) {
  const query = jest
    .fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>()
    .mockImplementation(async (sql) => {
      if (sql.includes('FROM revisoes_pedido')) return opcoes.retrato ? [{ retrato: opcoes.retrato }] : [];
      if (sql.includes('FROM usuarios'))
        return [{ ativo: true, papel: 'CLIENTE', email_verificado_em: new Date() }];
      if (sql.includes('FROM carrinhos')) return [{ id: 'carrinho' }];
      if (sql.includes('FROM cupons')) return [{ id: 'cupom', um_uso_por_cliente: true }];
      if (sql.includes('UPDATE cupons')) return opcoes.cupomEsgotado ? [] : [{ id: 'cupom' }];
      if (sql.includes('INSERT INTO pedidos')) return [{ id: 'pedido' }];
      if (sql.includes('INSERT INTO usos_cupom')) return [{ id: 'uso' }];
      if (sql.includes('UPDATE produtos'))
        return opcoes.semEstoque ? [] : [{ estoque: 3, estoque_minimo: opcoes.estoqueMinimo ?? 0 }];
      if (sql.includes('SELECT estoque FROM produtos')) return [{ estoque: 1 }];
      return [];
    });
  const manager = { query } as unknown as EntityManager;
  const calcular = jest
    .fn<RevisaoPedidoService['calcular']>()
    .mockResolvedValue({
      ...valores,
      revisaoHash: opcoes.hash ?? 'hash',
      descontoCupomCentavos: opcoes.desconto ?? 200,
    } as Awaited<ReturnType<RevisaoPedidoService['calcular']>>);
  const obterDetalhe = jest
    .fn<ConsultaPedidosService['obterDetalhe']>()
    .mockResolvedValue({ id: 'pedido' } as Awaited<ReturnType<ConsultaPedidosService['obterDetalhe']>>);
  return {
    query,
    manager,
    calcular,
    obterDetalhe,
    service: new CriacaoPedidoService(
      { calcular } as unknown as RevisaoPedidoService,
      { obterDetalhe } as unknown as ConsultaPedidosService,
    ),
  };
}

const retrato = (itens: object[], frete = 100) => ({
  subtotalCentavos: 4000,
  descontoCupomCentavos: 200,
  freteCentavos: frete,
  totalCentavos: 3800 + frete,
  itens,
});

describe('criação de pedido', () => {
  it('compara com o retrato da revisão: preço subiu, Promoção encerrada, item removido e Frete', async () => {
    const f = fixture({
      hash: 'outro',
      retrato: retrato(
        [
          { produtoId: 'a', quantidade: 2, precoUnitarioCentavos: 900, promocaoId: null },
          { produtoId: 'b', quantidade: 2, precoUnitarioCentavos: 800, promocaoId: 'promo' },
          { produtoId: 'c', quantidade: 1, precoUnitarioCentavos: 500, promocaoId: null },
        ],
        0,
      ),
    });
    await expect(f.service.criar(f.manager, 'cliente', entrada)).rejects.toMatchObject({
      codigo: 'VALORES_ALTERADOS',
      extensoes: {
        novosValores: {
          totalCentavos: 3900,
          alteracoes: [
            {
              produtoId: 'b',
              motivo: 'Promoção encerrada antes da confirmação',
              precoAnteriorCentavos: 800,
              precoAtualCentavos: 1000,
            },
            { produtoId: 'a', motivo: 'Preço aumentou', precoAnteriorCentavos: 900, precoAtualCentavos: 1000 },
            {
              produtoId: 'c',
              motivo: 'Item removido do carrinho após a revisão',
              precoAnteriorCentavos: 500,
              precoAtualCentavos: null,
            },
            { produtoId: null, motivo: 'Frete alterado', precoAnteriorCentavos: 0, precoAtualCentavos: 100 },
          ],
        },
      },
    });
    const leitura = f.query.mock.calls.find(([sql]) => sql.includes('FROM revisoes_pedido'));
    expect(leitura![0]).toContain('expira_em > now()');
    expect(leitura![1]).toEqual(['cliente', 'hash']);
  });
  it('marca preço reduzido, item novo e quantidade alterada sem misturar totais nos preços', async () => {
    const f = fixture({
      hash: 'outro',
      retrato: retrato([{ produtoId: 'a', quantidade: 1, precoUnitarioCentavos: 1100, promocaoId: null }]),
    });
    await expect(f.service.criar(f.manager, 'cliente', entrada)).rejects.toMatchObject({
      extensoes: {
        novosValores: {
          alteracoes: [
            {
              produtoId: 'b',
              motivo: 'Item incluído no carrinho após a revisão',
              precoAnteriorCentavos: null,
              precoAtualCentavos: 1000,
            },
            { produtoId: 'a', motivo: 'Preço reduzido', precoAnteriorCentavos: 1100, precoAtualCentavos: 1000 },
          ],
        },
      },
    });
    const g = fixture({
      hash: 'outro',
      retrato: retrato([
        { produtoId: 'a', quantidade: 2, precoUnitarioCentavos: 1000, promocaoId: null },
        { produtoId: 'b', quantidade: 3, precoUnitarioCentavos: 1000, promocaoId: null },
      ]),
    });
    await expect(g.service.criar(g.manager, 'cliente', entrada)).rejects.toMatchObject({
      extensoes: {
        novosValores: {
          alteracoes: [
            {
              produtoId: 'b',
              motivo: 'Quantidade alterada de 3 para 2',
              precoAnteriorCentavos: null,
              precoAtualCentavos: null,
            },
          ],
        },
      },
    });
  });
  it('não confunde Estoque insuficiente com valores alterados nem lê o retrato', async () => {
    const f = fixture({ hash: 'outro' });
    f.calcular.mockRejectedValueOnce(
      Object.assign(new Error('Estoque insuficiente.'), { codigo: 'ESTOQUE_INSUFICIENTE' }),
    );
    await expect(f.service.criar(f.manager, 'cliente', entrada)).rejects.toMatchObject({
      codigo: 'ESTOQUE_INSUFICIENTE',
    });
    expect(f.query.mock.calls.some(([sql]) => sql.includes('revisoes_pedido'))).toBe(false);
  });
  it('recusa revisão diferente antes de qualquer escrita e, sem retrato válido, informa somente valores atuais', async () => {
    const f = fixture({ hash: 'outro' });
    await expect(f.service.criar(f.manager, 'cliente', entrada)).rejects.toMatchObject({
      codigo: 'VALORES_ALTERADOS',
      extensoes: { novosValores: { totalCentavos: 3900, alteracoes: [] } },
    });
    expect(f.query.mock.calls.every(([sql]) => !/^\s*(INSERT|UPDATE|DELETE|WITH)/i.test(sql))).toBe(
      true,
    );
  });
  it('trava antes de calcular, grava snapshot, consome cupom e reserva em ordem', async () => {
    const f = fixture();
    await expect(f.service.criar(f.manager, 'cliente', entrada)).resolves.toEqual({ id: 'pedido' });
    const chamadas = f.query.mock.calls;
    expect(chamadas.findIndex(([sql]) => sql.includes('FOR UPDATE OF p'))).toBeLessThan(
      chamadas.findIndex(([sql]) => sql.includes('UPDATE cupons')),
    );
    expect(f.calcular).toHaveBeenCalledWith(f.manager, 'cliente', entrada);
    expect(chamadas.filter(([sql]) => sql.includes('UPDATE produtos')).map(([, p]) => p?.[0])).toEqual([
      'a',
      'b',
    ]);
    expect(
      chamadas
        .filter(([sql]) => sql.includes('INSERT INTO movimentacoes_estoque'))
        .map(([, p]) => p?.[1]),
    ).toEqual([-2, -2]);
    expect(chamadas.some(([sql]) => sql.includes('ON CONFLICT (cupom_id, cliente_id)'))).toBe(true);
    expect(chamadas.at(-1)?.[0]).toContain('DELETE FROM itens_carrinho');
    expect(f.obterDetalhe).toHaveBeenCalledWith(f.manager, 'cliente', 'pedido');
  });
  it('a Reserva que cruza o Estoque Mínimo grava o evento no outbox (RN-EST-06)', async () => {
    const f = fixture({ estoqueMinimo: 3 });
    await f.service.criar(f.manager, 'cliente', entrada);
    const eventos = f.query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO outbox_eventos'));
    expect(eventos.map(([, p]) => p?.[0])).toEqual(['a', 'b']);
    expect(JSON.parse(eventos[0]![1]![1] as string)).toMatchObject({ nomeProduto: 'Nome', estoqueAtual: 3, estoqueMinimo: 3 });
  });
  it('a Reserva que fica acima do Estoque Mínimo não grava evento', async () => {
    const f = fixture({ estoqueMinimo: 2 });
    await f.service.criar(f.manager, 'cliente', entrada);
    expect(f.query.mock.calls.some(([sql]) => sql.includes('outbox_eventos'))).toBe(false);
  });
  it('valida revisaoHash como 64 caracteres hexadecimais e normaliza para minúsculas (B6)', () => {
    const base = {
      enderecoEntregaId: '019a0e10-1111-7000-8000-000000000001',
      formaPagamento: 'PIX',
    };
    const maiusculo = 'A1B2C3D4'.repeat(8);
    expect(criarPedidoSchema.parse({ ...base, revisaoHash: maiusculo }).revisaoHash).toBe(
      maiusculo.toLowerCase(),
    );
    for (const invalido of ['', 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), 'hash-invalido-com-mais-de-32-chars']) {
      expect(criarPedidoSchema.safeParse({ ...base, revisaoHash: invalido }).success).toBe(false);
    }
  });
  it('sem cupom não toca em cupons nem usos_cupom; com cupom e desconto zero recusa 422 CUPOM_INVALIDO (B8)', async () => {
    const semCupom = fixture({ desconto: 0 });
    semCupom.calcular.mockResolvedValueOnce({
      ...valores,
      cupomCodigo: null,
      descontoCupomCentavos: 0,
    } as Awaited<ReturnType<RevisaoPedidoService['calcular']>>);
    await semCupom.service.criar(semCupom.manager, 'cliente', { ...entrada, cupomCodigo: undefined });
    expect(
      semCupom.query.mock.calls.some(
        ([sql]) => sql.includes('UPDATE cupons') || sql.includes('INSERT INTO usos_cupom'),
      ),
    ).toBe(false);

    const comCupomZero = fixture({ desconto: 0 });
    await expect(comCupomZero.service.criar(comCupomZero.manager, 'cliente', entrada)).rejects.toMatchObject({
      status: 422,
      codigo: 'CUPOM_INVALIDO',
    });
    expect(comCupomZero.query.mock.calls.some(([sql]) => sql.includes('INSERT INTO pedidos'))).toBe(false);
    expect(comCupomZero.query.mock.calls.some(([sql]) => sql.includes('UPDATE cupons'))).toBe(false);
  });
  it('recusa com 422 CUPOM_INVALIDO quando o valor total do Pedido é zero (M8)', async () => {
    const f = fixture();
    f.calcular.mockResolvedValueOnce({
      ...valores,
      descontoCupomCentavos: 4000,
      freteCentavos: 0,
      totalCentavos: 0,
    } as Awaited<ReturnType<RevisaoPedidoService['calcular']>>);
    await expect(f.service.criar(f.manager, 'cliente', entrada)).rejects.toMatchObject({
      status: 422,
      codigo: 'CUPOM_INVALIDO',
      detail: 'O desconto do Cupom não pode zerar o valor total do Pedido.',
    });
    expect(f.query.mock.calls.some(([sql]) => sql.includes('INSERT INTO pedidos'))).toBe(false);
  });
  it('propaga falha de reserva para rollback do chamador sem esvaziar o carrinho', async () => {
    const f = fixture({ semEstoque: true });
    await expect(f.service.criar(f.manager, 'cliente', entrada)).rejects.toMatchObject({
      codigo: 'ESTOQUE_INSUFICIENTE',
      extensoes: { itensSemEstoque: [{ estoqueDisponivel: 1 }] },
    });
    expect(f.query.mock.calls.some(([sql]) => sql.includes('DELETE FROM itens_carrinho'))).toBe(false);
  });
  it('recusa cupom esgotado antes de criar pedido', async () => {
    const f = fixture({ cupomEsgotado: true });
    await expect(f.service.criar(f.manager, 'cliente', entrada)).rejects.toMatchObject({
      codigo: 'CUPOM_INVALIDO',
    });
    expect(f.query.mock.calls.some(([sql]) => sql.includes('INSERT INTO pedidos'))).toBe(false);
  });
});
