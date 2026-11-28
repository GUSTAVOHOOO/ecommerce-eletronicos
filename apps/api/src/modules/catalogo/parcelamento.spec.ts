import { describe, expect, it } from '@jest/globals';
import { opcoesParcelamento } from './parcelamento.js';

describe('parcelamento', () => {
  it('distribui o resto na primeira parcela sem perda de centavos', () => {
    expect(opcoesParcelamento(10000, 1)[2]).toEqual({
      parcelas: 3,
      valorParcelaCentavos: 3333,
      valorPrimeiraParcelaCentavos: 3334,
      totalCentavos: 10000,
    });
    for (let total = 1; total <= 100000; total += 97) {
      for (const o of opcoesParcelamento(total, 5000)) {
        expect(o.valorPrimeiraParcelaCentavos + (o.parcelas - 1) * o.valorParcelaCentavos).toBe(total);
        if (o.parcelas > 1) expect(o.valorParcelaCentavos).toBeGreaterThanOrEqual(5000);
      }
    }
    expect(() => opcoesParcelamento(Number.MAX_SAFE_INTEGER + 1, 5000)).toThrow(RangeError);
  });
});
