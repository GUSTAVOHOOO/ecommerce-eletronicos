import Link from 'next/link';

export interface PaginacaoExplicitaProps {
  paginaAtual: number; totalItens: number; itensPorPagina: number;
  caminhoBase?: string; parametros?: Record<string, string | undefined>;
  rotulo?: { singular: string; plural: string };
}
const LINK = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const DESAB = 'tap inline-flex items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-muted-foreground opacity-50';
const montarHref = (base: string, params: Record<string, string | undefined>, pagina: number) => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
  qs.set('page', String(pagina));
  return `${base}?${qs.toString()}`;
};

export function PaginacaoExplicita({ paginaAtual, totalItens, itensPorPagina, caminhoBase = '/busca', parametros = {}, rotulo = { singular: 'produto', plural: 'produtos' } }: PaginacaoExplicitaProps) {
  if (totalItens <= 0) return null;
  const totalPaginas = Math.max(1, Math.ceil(totalItens / Math.max(1, itensPorPagina)));
  const atual = Math.min(Math.max(1, paginaAtual), totalPaginas);
  const inicio = Math.max(1, Math.min(atual - 2, totalPaginas - 4));
  const paginas = totalPaginas <= 7 ? Array.from({ length: totalPaginas }, (_, i) => i + 1) : [...new Set([1, totalPaginas, ...Array.from({ length: 5 }, (_, i) => Math.min(totalPaginas, inicio + i))])].sort((a, b) => a - b);
  return (
    <nav aria-label="Paginação de resultados" className="mt-8 flex flex-col items-center justify-between gap-3 rounded-xl bg-card p-4 shadow-hairline sm:flex-row">
      <p className="num text-sm text-muted-foreground">Página {atual} de {totalPaginas} · {totalItens} {totalItens === 1 ? rotulo.singular : rotulo.plural}</p>
      <div className="flex flex-wrap items-center gap-2">
        {atual > 1 ? <Link href={montarHref(caminhoBase, parametros, atual - 1)} className={LINK}>Anterior</Link> : <button type="button" disabled className={DESAB}>Anterior</button>}
        {paginas.map((n) => <Link key={n} href={montarHref(caminhoBase, parametros, n)} aria-current={n === atual ? 'page' : undefined} aria-label={`Página ${n}`} className={n === atual ? 'num tap inline-flex items-center justify-center rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground' : `num ${LINK}`}>{n}</Link>)}
        {atual < totalPaginas ? <Link href={montarHref(caminhoBase, parametros, atual + 1)} className={LINK}>Próxima</Link> : <button type="button" disabled className={DESAB}>Próxima</button>}
      </div>
    </nav>
  );
}
