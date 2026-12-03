import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource, EntityManager } from 'typeorm';
import { revisaoPedidoSchema } from './revisao-pedido.controller.js';
import { RevisaoPedidoService } from './revisao-pedido.service.js';
const entrada = {
  enderecoEntregaId: '019a0e10-1111-7000-8000-000000000001',
  formaPagamento: 'PIX' as const,
  parcelas: 1,
};
function fixture(estoque = 5, cupom?: object, precoCentavos = '10000') {
  const query = jest.fn<(sql: string) => Promise<unknown[]>>().mockImplementation(async (sql) => {
    if (sql === 'SET TRANSACTION READ ONLY') return [];
    if (sql.includes('FROM usuarios')) return [{ email_verificado_em: new Date() }];
    if (sql.includes('FROM enderecos_entrega'))
      return [
        {
          destinatario: 'Ana',
          cep: '01001000',
          logradouro: 'Rua',
          numero: '1',
          complemento: null,
          bairro: 'Centro',
          cidade: 'São Paulo',
          uf: 'SP',
        },
      ];
    if (sql.includes('FROM configuracoes_loja'))
      return [
        {
          max_unidades_por_produto: 5,
          max_pedidos_aguardando: 3,
          frete_gratis_acima_de_centavos: '29900',
          parcela_minima_centavos: '5000',
        },
      ];
    if (sql.includes('FROM pedidos')) return [];
    if (sql.includes('FROM carrinhos')) return [{ id: 'c1' }];
    if (sql.includes('FROM itens_carrinho'))
      return [
        {
          produto_id: 'p1',
          nome: 'Produto',
          marca: 'Marca',
          quantidade: 2,
          preco_centavos: precoCentavos,
          preco_promocional_centavos: null,
          promocao_id: null,
          ativo: true,
          estoque,
          peso_gramas: 100,
        },
      ];
    if (sql.includes('FROM cupons')) return cupom ? [cupom] : [];
    if (sql.includes('FROM regioes_frete'))
      return [{ prazo_entrega_dias_uteis: 3, valor_centavos: cupom ? '0' : '1000' }];
    throw new Error(sql);
  });
  const manager = { query } as unknown as EntityManager;
  const transaction = jest.fn(async (_isolation: string, fn: (m: EntityManager) => Promise<unknown>) =>
    fn(manager),
  );
  const gravar = jest.fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>().mockResolvedValue([]);
  return {
    service: new RevisaoPedidoService({ transaction, query: gravar } as unknown as DataSource),
    query,
    gravar,
    transaction,
  };
}
describe('revisão de pedido', () => {
  it('valida DTO estrito e normaliza parcelas', () => {
    expect(
      revisaoPedidoSchema.parse({ enderecoEntregaId: entrada.enderecoEntregaId, formaPagamento: 'PIX' })
        .parcelas,
    ).toBe(1);
    expect(revisaoPedidoSchema.safeParse({ ...entrada, totalCentavos: 1 }).success).toBe(false);
  });
  it('usa transação consistente e hash que ignora o Estoque, sem mutação na leitura', async () => {
    const f = fixture();
    const resultado = await f.service.revisar('cliente', entrada);
    expect(f.transaction.mock.calls[0]![0]).toBe('REPEATABLE READ');
    expect(f.query.mock.calls[0]![0]).toBe('SET TRANSACTION READ ONLY');
    expect(resultado).toMatchObject({
      subtotalCentavos: 20000,
      freteCentavos: 1000,
      totalCentavos: 21000,
      pesoTotalGramas: 200,
    });
    expect((await f.service.revisar('cliente', entrada)).revisaoHash).toBe(resultado.revisaoHash);
    // RN-PED-06 lida como "Estoque insuficiente": Estoque que ainda atende não muda o hash.
    expect((await fixture(4).service.revisar('cliente', entrada)).revisaoHash).toBe(
      resultado.revisaoHash,
    );
    expect(
      (await fixture(5, undefined, '11000').service.revisar('cliente', entrada)).revisaoHash,
    ).not.toBe(resultado.revisaoHash);
    expect(f.query.mock.calls.every(([sql]) => !/\b(UPDATE|INSERT|DELETE)\b/i.test(sql))).toBe(true);
  });
  it('grava o retrato fora da transação de leitura, com upsert por (cliente, hash) e validade de 30 min', async () => {
    const f = fixture();
    const resultado = await f.service.revisar('cliente', entrada);
    const upsert = f.gravar.mock.calls.find(([sql]) => sql.includes('INSERT INTO revisoes_pedido'));
    expect(upsert![0]).toContain('ON CONFLICT (cliente_id, revisao_hash) DO UPDATE');
    expect(upsert![0]).toContain('expira_em = EXCLUDED.expira_em');
    const [cliente, hash, retrato, minutos] = upsert![1]!;
    expect([cliente, hash, minutos]).toEqual(['cliente', resultado.revisaoHash, 30]);
    expect(JSON.parse(retrato as string)).toEqual({
      subtotalCentavos: 20000,
      descontoCupomCentavos: 0,
      freteCentavos: 1000,
      totalCentavos: 21000,
      itens: [
        { produtoId: 'p1', quantidade: 2, precoUnitarioCentavos: 10000, promocaoId: null },
      ],
    });
    const limpeza = f.gravar.mock.calls.find(([sql]) => sql.includes('DELETE FROM revisoes_pedido'));
    expect(limpeza![0]).toMatch(/expira_em <= now\(\)[\s\S]*LIMIT 100 FOR UPDATE SKIP LOCKED/);
  });
  it('não grava retrato quando a revisão é recusada', async () => {
    const f = fixture(1);
    await expect(f.service.revisar('cliente', entrada)).rejects.toMatchObject({
      codigo: 'ESTOQUE_INSUFICIENTE',
    });
    expect(f.gravar).not.toHaveBeenCalled();
  });
  it('retorna detalhes de estoque e recusa parcelas inválidas', async () => {
    await expect(fixture(1).service.revisar('cliente', entrada)).rejects.toMatchObject({
      codigo: 'ESTOQUE_INSUFICIENTE',
      extensoes: { itensSemEstoque: [{ produtoId: 'p1', estoqueDisponivel: 1 }] },
    });
    await expect(
      fixture().service.revisar('cliente', { ...entrada, parcelas: 2 }),
    ).rejects.toMatchObject({ codigo: 'PARCELAMENTO_INVALIDO' });
  });
  it('aceita total zero à vista sem opções de parcelamento', async () => {
    const cupom = {
      id: 'cupom',
      codigo: 'GRATIS',
      tipo: 'VALOR_FIXO',
      valor_centavos: '20000',
      percentual: null,
      teto_desconto_centavos: null,
      valor_minimo_pedido_centavos: null,
      acumula_com_promocao: true,
      um_uso_por_cliente: false,
      ativo: true,
      em_vigencia: true,
      disponivel: true,
    };
    const f = fixture(5, cupom);
    expect(await f.service.revisar('cliente', { ...entrada, cupomCodigo: 'GRATIS' })).toMatchObject({
      totalCentavos: 0,
      parcelas: 1,
      opcoesParcelamento: [],
    });
    await expect(
      f.service.revisar('cliente', {
        ...entrada,
        formaPagamento: 'CARTAO_CREDITO',
        parcelas: 2,
        cupomCodigo: 'GRATIS',
      }),
    ).rejects.toMatchObject({ codigo: 'PARCELAMENTO_INVALIDO' });
  });
});
