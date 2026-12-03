const FORMATADOR_BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Formata centavos inteiros para moeda BRL (`pt-BR`, RNF-ADQ-01). */
export function formatarCentavosBrl(centavos: number): string {
  if (!Number.isInteger(centavos)) throw new RangeError('Valor em dinheiro deve ser inteiro em centavos.');
  return FORMATADOR_BRL.format(centavos / 100);
}
