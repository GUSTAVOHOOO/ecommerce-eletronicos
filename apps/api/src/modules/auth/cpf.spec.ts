import { describe, expect, it } from '@jest/globals';
import { cpfValido } from './cpf.js';

describe('cpfValido (RN-CON-02)', () => {
  it('aceita CPF válido usado como fixture no projeto', () => {
    expect(cpfValido('52998224725')).toBe(true);
  });

  it('rejeita formato diferente de 11 dígitos ASCII', () => {
    for (const cpf of [
      '5299822472',
      '529982247250',
      '529.982.247-25',
      '５２９９８２２４７２５',
      '5299822472a',
      '',
    ]) {
      expect(cpfValido(cpf)).toBe(false);
    }
  });

  it('rejeita sequências com todos os dígitos iguais', () => {
    for (const digito of '0123456789') {
      expect(cpfValido(digito.repeat(11))).toBe(false);
    }
  });

  it('rejeita alterações isoladas em cada dígito da fixture', () => {
    const cpf = '52998224725';

    for (let indice = 0; indice < cpf.length; indice += 1) {
      const digitoAlterado = String((Number(cpf[indice]) + 1) % 10);
      const alterado = `${cpf.slice(0, indice)}${digitoAlterado}${cpf.slice(indice + 1)}`;
      expect(cpfValido(alterado)).toBe(false);
    }
  });
});
