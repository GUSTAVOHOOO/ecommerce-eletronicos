import Link from 'next/link';
export function EtapaPagamento() {
  return <section aria-labelledby="titulo-etapa-pagamento" className="rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-etapa-pagamento" className="text-lg font-semibold">3. Forma de Pagamento</h2><p className="mt-2 text-sm text-muted-foreground">PIX, cartão em até 12x sem juros e boleto serão integrados na próxima entrega.</p><div className="mt-4 border-t border-border pt-4"><Link href="/checkout?etapa=endereco" className="tap inline-flex items-center rounded-lg border border-border-strong px-4 text-sm font-medium hover:bg-muted">Voltar para Endereço</Link></div></section>;
}
