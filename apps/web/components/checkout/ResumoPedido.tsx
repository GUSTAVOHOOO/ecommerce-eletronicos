import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { CarrinhoSaida } from '@/lib/schemas/carrinho';

export function ResumoPedido({ carrinho }: { carrinho: CarrinhoSaida }) {
  const frete = !carrinho.freteSimulado ? 'Calculado no endereço' : carrinho.freteSimulado.freteGratis ? 'Grátis' : formatarCentavosBrl(carrinho.freteSimulado.valorCentavos);
  return (
    <aside aria-label="Resumo do Pedido" className="min-w-0 lg:col-span-4">
      <div className="rounded-xl bg-card p-5 shadow-hairline lg:sticky lg:top-20">
        <h2 className="text-base font-semibold">Resumo do Pedido</h2>
        <ul className="mt-3 space-y-2 border-b border-border pb-3 text-sm">{carrinho.itens.map((item) => <li key={item.produtoId} className="flex justify-between gap-2"><span className="text-muted-foreground">{item.quantidade}× {item.produtoNome}</span><span className="num shrink-0 font-medium">{formatarCentavosBrl(item.subtotalCentavos)}</span></li>)}</ul>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Subtotal</dt><dd className="num font-medium">{formatarCentavosBrl(carrinho.subtotalCentavos)}</dd></div>
          {carrinho.descontoCupomCentavos > 0 && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Desconto{carrinho.cupomAplicado ? ` (${carrinho.cupomAplicado})` : ''}</dt><dd className="num font-medium text-success">-{formatarCentavosBrl(carrinho.descontoCupomCentavos)}</dd></div>}
          <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Frete</dt><dd className={carrinho.freteSimulado?.freteGratis ? 'num font-semibold text-success' : 'num font-medium'}>{frete}</dd></div>
          <div className="flex items-baseline justify-between gap-2 border-t border-border pt-3"><dt className="font-semibold">Total à vista</dt><dd className="num text-2xl font-semibold">{formatarCentavosBrl(carrinho.totalEstimadoCentavos)}</dd></div>
        </dl>
        <p className="mt-2 text-xs text-muted-foreground">Até 12x sem juros no cartão (parcela mín. R$ 50,00) ou à vista no PIX/boleto.</p>
      </div>
    </aside>
  );
}
