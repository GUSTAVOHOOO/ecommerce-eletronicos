import { descontoCupom, percentualHalfEven as percentualDominio } from '../totais/calculo.js';

export { calcularFreteGratis } from '../totais/calculo.js';

export interface CupomCalculo {
  tipo: string;
  valor_centavos: string | null;
  percentual: number | null;
  teto_desconto_centavos: string | null;
  valor_minimo_pedido_centavos: string | null;
  acumula_com_promocao: boolean;
}

export function percentualHalfEven(valor: bigint, percentual: number): bigint {
  return percentualDominio(valor, BigInt(percentual));
}

/** Retorna null quando o cupom não é aplicável ao subtotal informado. */
export function aplicarCupom(subtotal: bigint, semPromocao: bigint, cupom: CupomCalculo): bigint | null {
  const comum = {
    acumulaComPromocao: cupom.acumula_com_promocao,
    tetoDescontoCentavos:
      cupom.teto_desconto_centavos === null ? null : BigInt(cupom.teto_desconto_centavos),
    valorMinimoPedidoCentavos:
      cupom.valor_minimo_pedido_centavos === null ? null : BigInt(cupom.valor_minimo_pedido_centavos),
  };
  const desconto = descontoCupom(
    subtotal,
    semPromocao,
    cupom.tipo === 'VALOR_FIXO'
      ? { ...comum, tipo: 'VALOR_FIXO', valorCentavos: BigInt(cupom.valor_centavos!) }
      : { ...comum, tipo: 'PERCENTUAL', percentual: BigInt(cupom.percentual!) },
  );
  return desconto === null ? null : subtotal - desconto;
}
