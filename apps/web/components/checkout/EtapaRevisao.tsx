import Link from 'next/link';
export function EtapaRevisao() {
  return <section aria-labelledby="titulo-etapa-revisao" className="rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-etapa-revisao" className="text-lg font-semibold">4. Revisão do Pedido</h2><p className="mt-2 text-sm text-muted-foreground">A revisão final e a confirmação do pedido serão integradas na próxima entrega.</p><div className="mt-4 border-t border-border pt-4"><Link href="/checkout?etapa=pagamento" className="tap inline-flex items-center rounded-lg border border-border-strong px-4 text-sm font-medium hover:bg-muted">Voltar para Pagamento</Link></div></section>;
}
