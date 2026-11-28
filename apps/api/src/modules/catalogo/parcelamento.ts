import type { components } from '@loja/contrato';

type Opcao = components['schemas']['OpcaoParcelamentoSaida'];

/** Divide valores inteiros sem criar nem perder centavos. */
export function opcoesParcelamento(total: number, minimo: number): Opcao[] {
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(minimo) || minimo < 1) {
    throw new RangeError('Valores de parcelamento devem ser inteiros seguros e positivos.');
  }
  const maximo = Math.max(1, Math.min(12, Math.floor(total / minimo)));
  return Array.from({ length: maximo }, (_, i) => {
    const parcelas = i + 1;
    const valor = Math.floor(total / parcelas);
    return {
      parcelas,
      valorParcelaCentavos: valor,
      valorPrimeiraParcelaCentavos: valor + (total % parcelas),
      totalCentavos: total,
    };
  });
}
