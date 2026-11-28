import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import { FreteService } from './frete.service.js';
import { percentualHalfEven } from './frete-calculo.js';

const id = '018f0000-0000-7000-8000-000000000001';
const entrada = { cep: '01310100', itens: [{ produtoId: id, quantidade: 1 }] };

function preparar(
  opcoes: {
    preco?: string;
    promocao?: boolean;
    peso?: number;
    cupom?: object | null;
    produto?: boolean;
  } = {},
) {
  const query = jest.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('FROM configuracoes_loja'))
      return [{ frete_gratis_acima_de_centavos: '29900', max_unidades_por_produto: 5 }];
    if (sql.includes('FROM produtos p'))
      return opcoes.produto === false
        ? []
        : [
            {
              id,
              preco: opcoes.preco ?? '29900',
              peso_gramas: opcoes.peso ?? 1000,
              promocao: opcoes.promocao ?? false,
            },
          ];
    if (sql.includes('FROM cupons')) return opcoes.cupom ? [opcoes.cupom] : [];
    if (sql.includes('FROM regioes_frete')) return [{ id: 'regiao', prazo_entrega_dias_uteis: 3 }];
    if (sql.includes('FROM faixas_frete'))
      return [{ valor_centavos: params?.[1] === '1000' ? '2000' : '1000' }];
    throw new Error('Consulta inesperada');
  });
  const transaction = async (
    _isolation: string,
    callback: (manager: { query: typeof query }) => Promise<unknown>,
  ) => callback({ query });
  return { service: new FreteService({ transaction } as unknown as DataSource), query };
}

const cupom = {
  tipo: 'PERCENTUAL',
  percentual: 10,
  valor_centavos: null,
  teto_desconto_centavos: null,
  valor_minimo_pedido_centavos: null,
  acumula_com_promocao: true,
};

describe('FreteService', () => {
  it('só oferece frete grátis acima do limite e calcula quanto falta para ultrapassá-lo', async () => {
    expect(await preparar().service.calcular(entrada)).toMatchObject({
      freteGratis: false,
      valorCentavos: 2000,
      faltaParaFreteGratisCentavos: 1,
      prazoEntregaDiasUteis: 3,
    });
    expect(await preparar({ preco: '29901' }).service.calcular(entrada)).toMatchObject({
      freteGratis: true,
      valorCentavos: 0,
      faltaParaFreteGratisCentavos: 0,
      prazoEntregaDiasUteis: 3,
    });
  });
  it('passa o peso total à consulta de faixa e rejeita produto ausente', async () => {
    const { service, query } = preparar({ peso: 999 });
    expect((await service.calcular(entrada)).valorCentavos).toBe(1000);
    expect(query.mock.calls.find(([sql]) => sql.includes('FROM faixas_frete'))?.[1]).toEqual([
      'regiao',
      '999',
    ]);
    await expect(preparar({ produto: false }).service.calcular(entrada)).rejects.toMatchObject({
      status: 404,
    });
    expect(
      (
        await preparar({ peso: 100 }).service.calcular({
          ...entrada,
          itens: [{ produtoId: id, quantidade: 6 }],
        })
      ).pesoTotalGramas,
    ).toBe(600);
  });
  it('aplica desconto antes do frete e não aceita cupom sem itens elegíveis', async () => {
    const resultado = await preparar({ preco: '30000', cupom }).service.calcular({
      ...entrada,
      cupomCodigo: 'DEZ',
    });
    expect(resultado).toMatchObject({ freteGratis: false, faltaParaFreteGratisCentavos: 2901 });
    await expect(
      preparar({ promocao: true, cupom: { ...cupom, acumula_com_promocao: false } }).service.calcular({
        ...entrada,
        cupomCodigo: 'DEZ',
      }),
    ).rejects.toMatchObject({ status: 422 });
  });
  it('limita o desconto fixo e percentual ao teto, e valida o mínimo antes do desconto', async () => {
    const fixo = { ...cupom, tipo: 'VALOR_FIXO', percentual: null, valor_centavos: '99999' };
    expect(
      (await preparar({ preco: '100', cupom: fixo }).service.calcular({ ...entrada, cupomCodigo: 'X' }))
        .faltaParaFreteGratisCentavos,
    ).toBe(29901);
    expect(
      (
        await preparar({
          preco: '30000',
          cupom: { ...cupom, teto_desconto_centavos: '1', valor_minimo_pedido_centavos: '30000' },
        }).service.calcular({ ...entrada, cupomCodigo: 'X' })
      ).faltaParaFreteGratisCentavos,
    ).toBe(0);
    await expect(
      preparar({
        preco: '29999',
        cupom: { ...cupom, valor_minimo_pedido_centavos: '30000' },
      }).service.calcular({ ...entrada, cupomCodigo: 'X' }),
    ).rejects.toMatchObject({ status: 422 });
  });
  it('arredonda meios centavos para o par', () => {
    expect(percentualHalfEven(25n, 10)).toBe(2n);
    expect(percentualHalfEven(35n, 10)).toBe(4n);
  });
});
