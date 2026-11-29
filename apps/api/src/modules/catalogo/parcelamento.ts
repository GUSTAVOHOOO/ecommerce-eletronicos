import type { components } from '@loja/contrato';
import { opcoesParcelamento as opcoesDominio } from '../totais/calculo.js';

type Opcao = components['schemas']['OpcaoParcelamentoSaida'];

/** Divide valores inteiros sem criar nem perder centavos. */
export function opcoesParcelamento(total: number, minimo: number): Opcao[] {
  if (!Number.isSafeInteger(total) || total < 1 || !Number.isSafeInteger(minimo) || minimo < 1) {
    throw new RangeError('Valores de parcelamento devem ser inteiros seguros e positivos.');
  }
  return opcoesDominio(BigInt(total), BigInt(minimo)).map((opcao) => ({
    parcelas: opcao.parcelas,
    valorParcelaCentavos: Number(opcao.valorParcelaCentavos),
    valorPrimeiraParcelaCentavos: Number(opcao.valorPrimeiraParcelaCentavos),
    totalCentavos: total,
  }));
}
