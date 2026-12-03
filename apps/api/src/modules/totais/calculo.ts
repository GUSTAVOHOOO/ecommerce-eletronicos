/** Valores monetários são sempre centavos inteiros. Promoções recebidas já estão vigentes. */
export interface ItemCalculo {
  quantidade: bigint;
  precoCentavos: bigint;
  precoPromocionalCentavos?: bigint | null;
}

export type Cupom = {
  acumulaComPromocao: boolean;
  tetoDescontoCentavos?: bigint | null;
  valorMinimoPedidoCentavos?: bigint | null;
} & ({ tipo: 'VALOR_FIXO'; valorCentavos: bigint } | { tipo: 'PERCENTUAL'; percentual: bigint });

export interface Totais {
  subtotalCentavos: bigint;
  elegivelCentavos: bigint;
  descontoCentavos: bigint;
  subtotalComDescontoCentavos: bigint;
  freteCentavos: bigint;
  totalCentavos: bigint;
  freteGratis: boolean;
  itens: Array<{ subtotalCentavos: bigint; descontoCentavos: bigint; totalCentavos: bigint }>;
}

function naoNegativo(valor: bigint): void {
  if (valor < 0n) throw new RangeError('Valores não podem ser negativos.');
}

export function percentualHalfEven(valor: bigint, percentual: bigint): bigint {
  naoNegativo(valor);
  if (percentual < 0n || percentual > 100n) throw new RangeError('Percentual inválido.');
  const produto = valor * percentual;
  const quociente = produto / 100n;
  const resto = produto % 100n;
  return quociente + (resto > 50n || (resto === 50n && quociente % 2n === 1n) ? 1n : 0n);
}

/** null indica cupom inaplicável; a avaliação não consome nem reserva usos. */
export function descontoCupom(subtotal: bigint, semPromocao: bigint, cupom: Cupom): bigint | null {
  naoNegativo(subtotal);
  naoNegativo(semPromocao);
  if (semPromocao > subtotal) throw new RangeError('Base sem promoção inválida.');
  const minimo = cupom.valorMinimoPedidoCentavos ?? 0n;
  naoNegativo(minimo);
  if (subtotal < minimo) return null;
  const base = cupom.acumulaComPromocao ? subtotal : semPromocao;
  if (base === 0n) return null;
  let desconto: bigint;
  if (cupom.tipo === 'VALOR_FIXO') {
    naoNegativo(cupom.valorCentavos);
    desconto = cupom.valorCentavos;
  } else {
    desconto = percentualHalfEven(base, cupom.percentual);
  }
  if (cupom.tetoDescontoCentavos != null) {
    naoNegativo(cupom.tetoDescontoCentavos);
    if (desconto > cupom.tetoDescontoCentavos) desconto = cupom.tetoDescontoCentavos;
  }
  const efetivo = desconto > base ? base : desconto;
  return efetivo === 0n ? null : efetivo;
}

export function calcularFreteGratis(
  subtotal: bigint,
  limite: bigint,
): { gratis: boolean; falta: bigint } {
  naoNegativo(subtotal);
  naoNegativo(limite);
  const gratis = subtotal > limite;
  return { gratis, falta: gratis ? 0n : limite - subtotal + 1n };
}

/** null indica que o cupom informado não é aplicável. */
export function calcularTotais(entrada: {
  itens: readonly ItemCalculo[];
  cupom?: Cupom | null;
  freteBaseCentavos: bigint;
  freteGratisAcimaDeCentavos: bigint;
}): Totais | null {
  naoNegativo(entrada.freteBaseCentavos);
  let subtotal = 0n;
  let semPromocao = 0n;
  const linhas: Array<{ subtotalCentavos: bigint; elegivel: boolean }> = [];
  for (const item of entrada.itens) {
    if (item.quantidade <= 0n) throw new RangeError('Quantidade deve ser positiva.');
    if (item.precoCentavos <= 0n) throw new RangeError('Preço deve ser positivo.');
    if (item.precoPromocionalCentavos != null) {
      if (item.precoPromocionalCentavos <= 0n || item.precoPromocionalCentavos >= item.precoCentavos) {
        throw new RangeError('Preço promocional inválido.');
      }
    }
    const valor = (item.precoPromocionalCentavos ?? item.precoCentavos) * item.quantidade;
    subtotal += valor;
    if (item.precoPromocionalCentavos == null) semPromocao += valor;
    linhas.push({
      subtotalCentavos: valor,
      elegivel:
        !entrada.cupom || entrada.cupom.acumulaComPromocao || item.precoPromocionalCentavos == null,
    });
  }
  const elegivel = entrada.cupom && !entrada.cupom.acumulaComPromocao ? semPromocao : subtotal;
  const desconto = entrada.cupom ? descontoCupom(subtotal, semPromocao, entrada.cupom) : 0n;
  if (desconto === null) return null;
  const subtotalComDesconto = subtotal - desconto;
  const freteGratis = calcularFreteGratis(
    subtotalComDesconto,
    entrada.freteGratisAcimaDeCentavos,
  ).gratis;
  const frete = freteGratis ? 0n : entrada.freteBaseCentavos;
  // Trunca as parcelas proporcionais e entrega a diferença na ordem dos itens elegíveis,
  // respeitando o valor de cada linha mesmo quando a primeira não comporta todo o resto.
  const descontos = linhas.map((linha) =>
    linha.elegivel && elegivel > 0n ? (desconto * linha.subtotalCentavos) / elegivel : 0n,
  );
  let resto = desconto - descontos.reduce((soma, valor) => soma + valor, 0n);
  for (let i = 0; i < linhas.length && resto > 0n; i++) {
    const linha = linhas[i]!;
    if (!linha.elegivel) continue;
    const capacidade = linha.subtotalCentavos - descontos[i]!;
    const acrescimo = resto < capacidade ? resto : capacidade;
    descontos[i] = descontos[i]! + acrescimo;
    resto -= acrescimo;
  }
  const itens = linhas.map((linha, i) => ({
    subtotalCentavos: linha.subtotalCentavos,
    descontoCentavos: descontos[i]!,
    totalCentavos: linha.subtotalCentavos - descontos[i]!,
  }));
  return {
    subtotalCentavos: subtotal,
    elegivelCentavos: elegivel,
    descontoCentavos: desconto,
    subtotalComDescontoCentavos: subtotalComDesconto,
    freteCentavos: frete,
    totalCentavos: subtotalComDesconto + frete,
    freteGratis,
    itens,
  };
}

export interface OpcaoParcelamento {
  parcelas: number;
  valorParcelaCentavos: bigint;
  valorPrimeiraParcelaCentavos: bigint;
  totalCentavos: bigint;
}

export function opcoesParcelamento(total: bigint, minimo: bigint): OpcaoParcelamento[] {
  if (total < 1n || minimo < 1n) throw new RangeError('Valores de parcelamento devem ser positivos.');
  const limite = total / minimo;
  const maximo = limite < 1n ? 1 : limite > 12n ? 12 : Number(limite);
  return Array.from({ length: maximo }, (_, i) => {
    const parcelas = i + 1;
    const valor = total / BigInt(parcelas);
    return {
      parcelas,
      valorParcelaCentavos: valor,
      valorPrimeiraParcelaCentavos: valor + (total % BigInt(parcelas)),
      totalCentavos: total,
    };
  });
}
