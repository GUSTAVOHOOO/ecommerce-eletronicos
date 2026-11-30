import { describe, expect, it, vi } from 'vitest';
import {
  cvvValido, detectarBandeiraCartao, luhnValido, mascararNumeroCartao,
  mascararValidadeCartao, parseValidadeCartao, ultimos4DigitosCartao, validadeCartaoNaoVencida,
} from '@/lib/cartao';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { cartaoPagamentoSchema } from '@/lib/schemas/pagamento';

describe('cartao e dinheiro', () => {
  it('valida Luhn sem logar o número do cartão', () => {
    const spyLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    const spyInfo = vi.spyOn(console, 'info').mockImplementation(() => {});
    expect(luhnValido('4242 4242 4242 4242')).toBe(true);
    expect(luhnValido('5555555555554444')).toBe(true);
    expect(luhnValido('4532015112830366')).toBe(true);
    expect(luhnValido('4242424242424243')).toBe(false);
    expect(luhnValido('424242424242')).toBe(false);
    expect(luhnValido('4'.repeat(20))).toBe(false);
    expect(spyLog).not.toHaveBeenCalled();
    expect(spyInfo).not.toHaveBeenCalled();
    spyLog.mockRestore();
    spyInfo.mockRestore();
  });

  it('aplica máscara em grupos de 4, extrai finais e detecta bandeira', () => {
    expect(mascararNumeroCartao('4242abc424242424242')).toBe('4242 4242 4242 4242');
    expect(mascararNumeroCartao('1'.repeat(22))).toBe('1111 1111 1111 1111 111');
    expect(ultimos4DigitosCartao('4242 4242 4242 0366')).toBe('0366');
    expect(mascararValidadeCartao('12309')).toBe('12/30');
    expect(detectarBandeiraCartao('4242')).toBe('Visa');
    expect(detectarBandeiraCartao('5555')).toBe('Mastercard');
    expect(detectarBandeiraCartao('4011')).toBe('Elo');
    expect(detectarBandeiraCartao('3782')).toBe('American Express');
    expect(detectarBandeiraCartao('606282')).toBe('Hipercard');
    expect(detectarBandeiraCartao('')).toBeNull();
  });

  it('valida validade MM/AA não vencida e CVV', () => {
    const ref = new Date('2026-11-15T12:00:00Z');
    expect(parseValidadeCartao('13/30')).toBeNull();
    expect(validadeCartaoNaoVencida('10/26', ref)).toBe(false);
    expect(validadeCartaoNaoVencida('11/26', ref)).toBe(true);
    expect(validadeCartaoNaoVencida('01/27', ref)).toBe(true);
    expect(validadeCartaoNaoVencida('1230', ref)).toBe(false);
    expect(cvvValido('123')).toBe(true);
    expect(cvvValido('1234')).toBe(true);
    expect(cvvValido('12')).toBe(false);
    expect(cvvValido('12a')).toBe(false);
  });

  it('valida o schema Zod de pagamento com cartão e formata centavos BRL', () => {
    const ok = cartaoPagamentoSchema.safeParse({
      numero: '4242 4242 4242 4242', nomeTitular: ' Maria Silva ', validade: '12/30', cvv: '123', parcelas: '6',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data).toEqual({
        numero: '4242424242424242', nomeTitular: 'Maria Silva', validade: '12/30', cvv: '123', parcelas: 6,
      });
    }

    const invalido = cartaoPagamentoSchema.safeParse({
      numero: '4242424242424243', nomeTitular: 'A', validade: '01/20', cvv: '99', parcelas: 13,
    });
    expect(invalido.success).toBe(false);
    if (!invalido.success) {
      const campos = invalido.error.flatten().fieldErrors;
      expect(campos.numero).toBeDefined();
      expect(campos.nomeTitular).toBeDefined();
      expect(campos.validade).toBeDefined();
      expect(campos.cvv).toBeDefined();
      expect(campos.parcelas).toBeDefined();
    }

    expect(formatarCentavosBrl(19990)).toMatch(/^R\$\s*199,90$/);
    expect(formatarCentavosBrl(0)).toMatch(/^R\$\s*0,00$/);
    expect(() => formatarCentavosBrl(10.5)).toThrow(RangeError);
  });
});
