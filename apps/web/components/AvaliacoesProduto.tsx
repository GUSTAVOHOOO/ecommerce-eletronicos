import Link from 'next/link';
import { Star } from 'lucide-react';

export interface AvaliacaoPublicaItem { id: string; autorNome: string; nota: number; comentario: string | null; criadoEm: string; atualizadoEm: string; }
export interface AvaliacoesProdutoProps { slug: string; notaMedia: number | null; totalAvaliacoes: number; avaliacoes: readonly AvaliacaoPublicaItem[]; paginaAtual: number; itensPorPagina: number; totalPaginado: number; }

const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' });
const LINK = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const DESAB = 'tap inline-flex items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-muted-foreground opacity-50';

export function AvaliacoesProduto({ slug, notaMedia, totalAvaliacoes, avaliacoes, paginaAtual, itensPorPagina, totalPaginado }: AvaliacoesProdutoProps) {
  const total = Math.max(totalAvaliacoes, totalPaginado), totalPaginas = Math.max(1, Math.ceil(totalPaginado / Math.max(1, itensPorPagina)));
  const atual = Math.min(Math.max(1, paginaAtual), totalPaginas), inicio = Math.max(1, Math.min(atual - 2, totalPaginas - 4));
  const paginas = totalPaginas <= 7 ? Array.from({ length: totalPaginas }, (_, i) => i + 1) : [...new Set([1, totalPaginas, ...Array.from({ length: 5 }, (_, i) => Math.min(totalPaginas, inicio + i))])].sort((a, b) => a - b);
  const href = (n: number) => `/produtos/${encodeURIComponent(slug)}?paginaAvaliacoes=${n}#avaliacoes`;
  return (
    <section id="avaliacoes" aria-labelledby="titulo-avaliacoes" className="rounded-xl bg-card p-5 shadow-hairline">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="titulo-avaliacoes" className="text-lg font-semibold tracking-tight text-foreground">Avaliações de Clientes (<span className="num">{total}</span>)</h2>{notaMedia !== null && total > 0 && <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Star aria-hidden="true" className="size-4 fill-current text-warning-strong" strokeWidth={1.75} /><span className="num">{notaMedia.toFixed(1).replace('.', ',')} / 5</span></p>}</div>
      {avaliacoes.length > 0 ? (<>
        <ol className="mt-4 space-y-3">{avaliacoes.map((av) => <li key={av.id} className="rounded-lg border border-border bg-background p-4"><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><strong className="text-sm font-semibold text-foreground">{av.autorNome}</strong><time dateTime={av.criadoEm} className="num">{DATA_BR.format(new Date(av.criadoEm))}</time></div><p className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary-text"><span aria-hidden="true">{'★'.repeat(av.nota)}{'☆'.repeat(5 - av.nota)}</span><span className="num text-foreground">{av.nota} de 5 estrelas</span></p><p className="mt-2 text-sm text-muted-foreground">{av.comentario ?? 'Avaliação sem comentário.'}</p></li>)}</ol>
        <nav aria-label="Paginação de avaliações" className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <p className="num text-xs text-muted-foreground">Página {atual} de {totalPaginas}</p>
          <div className="flex flex-wrap items-center gap-2">
            {atual > 1 ? <Link href={href(atual - 1)} className={LINK}>Anterior</Link> : <button type="button" disabled className={DESAB}>Anterior</button>}
            {paginas.map((n) => <Link key={n} href={href(n)} aria-current={n === atual ? 'page' : undefined} aria-label={`Página ${n}`} className={n === atual ? 'num tap inline-flex items-center justify-center rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground' : `num ${LINK}`}>{n}</Link>)}
            {atual < totalPaginas ? <Link href={href(atual + 1)} className={LINK}>Próxima</Link> : <button type="button" disabled className={DESAB}>Próxima</button>}
          </div>
        </nav>
      </>) : <p role="status" className="mt-3 text-sm text-muted-foreground">Este produto ainda não possui avaliações publicadas.</p>}
    </section>
  );
}
