// [UC-CAR-01] [RN-PRC-09] [RN-FRT-03] [RNF-INT-07] [RNF-INT-09] Resumo financeiro em centavos e CTA para o checkout.
import Link from 'next/link';
import { LIMITE_FRETE_GRATIS_CENTAVOS } from '@/components/carrinho/BarraFreteGratis';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { CarrinhoSaida } from '@/lib/schemas/carrinho';

export function ResumoCarrinho({ carrinho }: Readonly<{ carrinho: CarrinhoSaida }>) {
  const subLiq = Math.max(0, carrinho.subtotalCentavos - carrinho.descontoCupomCentavos);
  const gratis = carrinho.freteSimulado ? carrinho.freteSimulado.freteGratis : subLiq > LIMITE_FRETE_GRATIS_CENTAVOS;
  const frete = carrinho.freteSimulado
    ? (gratis ? 'Grátis' : formatarCentavosBrl(carrinho.freteSimulado.valorCentavos))
    : (gratis ? 'Grátis' : 'Calcule pelo CEP');
  return (
    <aside aria-label="Resumo do Pedido" className="rounded-xl bg-card p-4 shadow-hairline lg:sticky lg:top-20">
      <h2 className="text-base font-semibold text-foreground">Resumo do Pedido</h2>
      <dl className="mt-3 space-y-2 text-sm">
        <div className="flex items-center justify-between gap-2"><dt className="text-muted-foreground">Subtotal dos Produtos</dt><dd className="num font-medium text-foreground">{formatarCentavosBrl(carrinho.subtotalCentavos)}</dd></div>
        {carrinho.descontoCupomCentavos > 0 && <div className="flex items-center justify-between gap-2 text-success"><dt>Desconto{carrinho.cupomAplicado ? ` (${carrinho.cupomAplicado})` : ''}</dt><dd className="num font-medium">- {formatarCentavosBrl(carrinho.descontoCupomCentavos)}</dd></div>}
        <div className="flex items-center justify-between gap-2"><dt className="text-muted-foreground">Frete</dt><dd className={gratis ? 'num font-semibold text-success' : 'num font-medium text-foreground'}>{frete}</dd></div>
        <div className="flex items-baseline justify-between gap-2 border-t border-border pt-3"><dt className="text-base font-semibold text-foreground">Total estimado</dt><dd aria-live="polite" className="num text-2xl font-semibold tracking-tight text-foreground">{formatarCentavosBrl(carrinho.totalEstimadoCentavos)}</dd></div>
      </dl>
      {carrinho.descontoCupomCentavos > 0 && <p className="mt-2 text-xs text-muted-foreground">O desconto do cupom aplica-se apenas aos Produtos e nunca abate o Frete.</p>}
      <p className="mt-3 text-xs text-muted-foreground">Os valores são conferidos novamente na tela de Revisão do Pedido antes da confirmação.</p>
      <div className="mt-4 flex flex-col gap-2">
        <Link href="/checkout" className="tap inline-flex w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[background-color,transform] duration-[120ms] ease-snappy hover:bg-primary-hover active:scale-[0.98]">Finalizar compra</Link>
        <Link href="/" className="tap inline-flex w-full items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">Continuar comprando</Link>
      </div>
    </aside>
  );
}
