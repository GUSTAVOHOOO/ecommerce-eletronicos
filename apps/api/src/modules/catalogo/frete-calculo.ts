export interface CupomCalculo {
  tipo: string;
  valor_centavos: string | null;
  percentual: number | null;
  teto_desconto_centavos: string | null;
  valor_minimo_pedido_centavos: string | null;
  acumula_com_promocao: boolean;
}

export function percentualHalfEven(valor: bigint, percentual: number): bigint {
  const produto = valor * BigInt(percentual);
  const quociente = produto / 100n;
  const resto = produto % 100n;
  return quociente + (resto > 50n || (resto === 50n && quociente % 2n === 1n) ? 1n : 0n);
}

/** Retorna null quando o cupom não é aplicável ao subtotal informado. */
export function aplicarCupom(subtotal: bigint, semPromocao: bigint, cupom: CupomCalculo): bigint | null {
  if (
    cupom.valor_minimo_pedido_centavos !== null &&
    subtotal < BigInt(cupom.valor_minimo_pedido_centavos)
  )
    return null;
  const base = cupom.acumula_com_promocao ? subtotal : semPromocao;
  if (base === 0n) return null;
  let desconto =
    cupom.tipo === 'VALOR_FIXO'
      ? BigInt(cupom.valor_centavos!)
      : percentualHalfEven(base, cupom.percentual!);
  if (cupom.teto_desconto_centavos !== null && desconto > BigInt(cupom.teto_desconto_centavos))
    desconto = BigInt(cupom.teto_desconto_centavos);
  if (desconto > base) desconto = base;
  return subtotal - desconto;
}

export function calcularFreteGratis(
  subtotal: bigint,
  limite: bigint,
): { gratis: boolean; falta: bigint } {
  const gratis = subtotal > limite;
  return { gratis, falta: gratis ? 0n : limite - subtotal + 1n };
}
