import Link from 'next/link';
export function EtapaEndereco() {
  return <section aria-labelledby="titulo-etapa-endereco" className="rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-etapa-endereco" className="text-lg font-semibold">2. Endereço de Entrega</h2><p className="mt-2 text-sm text-muted-foreground">Seleção e cadastro de endereço serão integrados na próxima entrega.</p><div className="mt-4 border-t border-border pt-4"><Link href="/checkout?etapa=identificacao" className="tap inline-flex items-center rounded-lg border border-border-strong px-4 text-sm font-medium hover:bg-muted">Voltar para Identificação</Link></div></section>;
}
