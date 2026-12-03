import { describe, expect, it } from '@jest/globals';
import { calcularTotais, descontoCupom, opcoesParcelamento, type Cupom, type ItemCalculo } from './calculo.js';

const fixo = (valorCentavos: bigint, minimo?: bigint): Cupom => ({
  tipo: 'VALOR_FIXO',
  valorCentavos,
  acumulaComPromocao: true,
  valorMinimoPedidoCentavos: minimo,
});
const percentual = (valor: bigint, acumula = true, teto?: bigint): Cupom => ({
  tipo: 'PERCENTUAL',
  percentual: valor,
  acumulaComPromocao: acumula,
  tetoDescontoCentavos: teto,
});
const item = (precoCentavos: bigint, precoPromocionalCentavos?: bigint): ItemCalculo => ({
  quantidade: 1n,
  precoCentavos,
  precoPromocionalCentavos,
});

describe('motor de totais', () => {
  it('reproduz os 12 cenários de referência', () => {
    const cenarios: Array<[ItemCalculo[], Cupom | undefined, bigint, bigint[] | null]> = [
      [[item(18990n)], undefined, 1990n, [18990n, 18990n, 0n, 18990n, 1990n, 20980n]],
      [[item(29900n)], undefined, 1990n, [29900n, 29900n, 0n, 29900n, 1990n, 31890n]],
      [[item(29901n)], undefined, 1990n, [29901n, 29901n, 0n, 29901n, 0n, 29901n]],
      [[item(120000n, 100000n)], undefined, 2490n, [100000n, 100000n, 0n, 100000n, 0n, 100000n]],
      [[item(32000n)], fixo(5000n), 1990n, [32000n, 32000n, 5000n, 27000n, 1990n, 28990n]],
      [[item(35000n)], fixo(5000n), 1990n, [35000n, 35000n, 5000n, 30000n, 0n, 30000n]],
      [[item(20000n)], fixo(50000n), 2500n, [20000n, 20000n, 20000n, 0n, 2500n, 2500n]],
      [[item(25n)], percentual(10n), 1490n, [25n, 25n, 2n, 23n, 1490n, 1513n]],
      [[item(35n)], percentual(10n), 1490n, [35n, 35n, 4n, 31n, 1490n, 1521n]],
      [
        [item(20000n), item(18990n, 15000n)],
        percentual(20n, false, 3000n),
        2490n,
        [35000n, 20000n, 3000n, 32000n, 0n, 32000n],
      ],
      [[item(18990n, 15000n)], percentual(20n, false, 3000n), 1990n, null],
      [[item(50000n)], fixo(4000n, 50000n), 2490n, [50000n, 50000n, 4000n, 46000n, 0n, 46000n]],
    ];
    for (const [itens, cupom, freteBaseCentavos, esperado] of cenarios) {
      const resultado = calcularTotais({
        itens,
        cupom,
        freteBaseCentavos,
        freteGratisAcimaDeCentavos: 29900n,
      });
      expect(
        resultado && [
          resultado.subtotalCentavos,
          resultado.elegivelCentavos,
          resultado.descontoCentavos,
          resultado.subtotalComDescontoCentavos,
          resultado.freteCentavos,
          resultado.totalCentavos,
        ],
      ).toEqual(esperado);
    }
  });

  it('rateia proporcionalmente apenas linhas elegíveis e distribui o resto sem exceder a linha', () => {
    const resultado = calcularTotais({
      itens: [item(10n, 1n), item(1n), item(2n), item(2n), item(2n)],
      cupom: { tipo: 'VALOR_FIXO', valorCentavos: 6n, acumulaComPromocao: false },
      freteBaseCentavos: 0n,
      freteGratisAcimaDeCentavos: 100n,
    });
    expect(resultado?.itens.map((linha) => linha.descontoCentavos)).toEqual([0n, 1n, 2n, 2n, 1n]);
    expect(resultado?.itens.reduce((soma, linha) => soma + linha.descontoCentavos, 0n)).toBe(6n);
    expect(resultado?.freteGratis).toBe(false);
    expect(
      calcularTotais({ itens: [item(101n)], freteBaseCentavos: 0n, freteGratisAcimaDeCentavos: 100n })
        ?.freteGratis,
    ).toBe(true);
    const proporcional = calcularTotais({
      itens: [item(100n), item(200n)],
      cupom: fixo(100n),
      freteBaseCentavos: 0n,
      freteGratisAcimaDeCentavos: 100n,
    });
    expect(proporcional?.itens.map((linha) => linha.descontoCentavos)).toEqual([34n, 66n]);
  });

  it('considera quantidade, mínimo e limite de desconto sobre itens elegíveis', () => {
    const itens = [{ ...item(10000n), quantidade: 2n }, item(12000n, 10000n)];
    const entrada = { itens, freteBaseCentavos: 1000n, freteGratisAcimaDeCentavos: 29900n };
    expect(calcularTotais({ ...entrada, cupom: fixo(1n, 30001n) })).toBeNull();
    expect(
      calcularTotais({
        ...entrada,
        cupom: { tipo: 'VALOR_FIXO', valorCentavos: 50000n, acumulaComPromocao: false },
      }),
    ).toMatchObject({
      subtotalCentavos: 30000n,
      elegivelCentavos: 20000n,
      descontoCentavos: 20000n,
      totalCentavos: 11000n,
    });
    expect(calcularTotais(entrada)).toEqual(calcularTotais(entrada));
  });

  it('retorna null quando desconto do cupom arredonda para 0 centavos (B8)', () => {
    // 1% de 10 centavos = 0.1 -> half-even arredonda para 0n
    expect(descontoCupom(10n, 10n, percentual(1n))).toBeNull();
    expect(
      calcularTotais({
        itens: [item(10n)],
        cupom: percentual(1n),
        freteBaseCentavos: 1000n,
        freteGratisAcimaDeCentavos: 29900n,
      }),
    ).toBeNull();
    // Cupom de valor fixo 0 ou teto 0 também retorna null
    expect(descontoCupom(1000n, 1000n, fixo(0n))).toBeNull();
    expect(descontoCupom(1000n, 1000n, percentual(10n, true, 0n))).toBeNull();
  });

  it('divide 1.000 totais determinísticos sem perda e mantém uma parcela legada', () => {
    let estado = 20261127n;
    for (let i = 0; i < 1000; i++) {
      estado = (estado * 1664525n + 1013904223n) % 4294967296n;
      const total = estado + 1n;
      const minimo = BigInt((i % 10000) + 1);
      const opcoes = opcoesParcelamento(total, minimo);
      expect(opcoes.length).toBeGreaterThanOrEqual(1);
      expect(opcoes.length).toBeLessThanOrEqual(12);
      for (const opcao of opcoes) {
        expect(
          opcao.valorPrimeiraParcelaCentavos + BigInt(opcao.parcelas - 1) * opcao.valorParcelaCentavos,
        ).toBe(total);
        expect(opcao.valorPrimeiraParcelaCentavos - opcao.valorParcelaCentavos).toBe(
          total % BigInt(opcao.parcelas),
        );
        if (opcao.parcelas > 1) expect(opcao.valorParcelaCentavos).toBeGreaterThanOrEqual(minimo);
      }
    }
    expect(opcoesParcelamento(1n, 5000n)).toHaveLength(1);
    expect(opcoesParcelamento(10000n, 1n)[2]).toMatchObject({
      valorPrimeiraParcelaCentavos: 3334n,
      valorParcelaCentavos: 3333n,
    });
  });
});
