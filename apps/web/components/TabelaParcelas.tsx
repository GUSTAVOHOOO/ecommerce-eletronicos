export interface OpcaoParcelamentoItem { parcelas: number; valorParcelaCentavos: number; valorPrimeiraParcelaCentavos: number; totalCentavos: number; }
export interface TabelaParcelasProps { precoAtualCentavos: number; opcoes?: readonly OpcaoParcelamentoItem[]; }

const MIN_PARCELA = 5000;
const brl = (centavos: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100);

function gerarOpcoes(preco: number): OpcaoParcelamentoItem[] {
  const lista: OpcaoParcelamentoItem[] = [];
  for (let p = 1; p <= 12 && Math.floor(preco / p) >= MIN_PARCELA; p += 1) {
    const valor = Math.floor(preco / p);
    lista.push({ parcelas: p, valorParcelaCentavos: valor, valorPrimeiraParcelaCentavos: preco - valor * (p - 1), totalCentavos: preco });
  }
  return lista;
}

export function TabelaParcelas({ precoAtualCentavos, opcoes }: TabelaParcelasProps) {
  if (precoAtualCentavos < MIN_PARCELA) return null;
  const validas = (opcoes?.length ? opcoes : gerarOpcoes(precoAtualCentavos))
    .filter((o) => o.parcelas >= 1 && o.parcelas <= 12 && o.valorParcelaCentavos >= MIN_PARCELA)
    .sort((a, b) => a.parcelas - b.parcelas);
  const melhor = validas.at(-1);
  if (!melhor) return null;
  return (
    <div className="mt-2">
      <p className="num text-sm text-foreground">{melhor.parcelas > 1 ? 'ou até ' : 'em '}<strong>{melhor.parcelas}x de {brl(melhor.valorParcelaCentavos)}</strong> sem juros no cartão (total {brl(melhor.totalCentavos)})</p>
      <details className="mt-3 rounded-lg border border-border bg-card"><summary className="tap flex cursor-pointer items-center justify-between px-3 text-xs font-semibold text-primary-text">Ver tabela de parcelas (até 12x sem juros, parcela mín. R$ 50,00)</summary><ul className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border p-3 text-xs sm:grid-cols-3">{validas.map((op) => <li key={op.parcelas} className={op.parcelas === melhor.parcelas ? 'num font-semibold' : 'num'}>{op.parcelas}x de {brl(op.valorParcelaCentavos)} sem juros</li>)}</ul></details>
    </div>
  );
}
