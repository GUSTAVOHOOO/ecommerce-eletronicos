import Link from 'next/link';
import { CardProdutoVitrine } from '@/components/CardProdutoVitrine';
import type { Categoria, Parametros } from '@/lib/catalogo-listagem';
import { categoriasPlanas } from '@/lib/catalogo-listagem';
import type { z } from 'zod';
import type { resultadoSchema } from '@/lib/catalogo-listagem';
const campo = 'tap w-full rounded-lg border border-input bg-card px-3 text-foreground';
const botao =
  'tap inline-flex items-center justify-center rounded-lg border border-border-strong px-4 font-medium hover:bg-muted';
export function ListagemVitrine({
  titulo,
  categorias,
  resultado,
  params,
  categoriaFixa,
}: {
  titulo: string;
  categorias: Categoria[];
  resultado: z.infer<typeof resultadoSchema>;
  params: Parametros;
  categoriaFixa?: string;
}) {
  const valor = (chave: string) =>
    typeof params[chave] === 'string' ? (params[chave] as string) : '';
  const paginaHref = (pagina: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params))
      if (typeof v === 'string' && v && k !== 'page') q.set(k, v);
    q.set('page', String(pagina));
    return `?${q}`;
  };
  const paginas = Math.max(1, Math.ceil(resultado.total / resultado.size));
  const base = categoriaFixa ? `/categorias/${encodeURIComponent(categoriaFixa)}` : '/busca';
  return (
    <main id="conteudo" className="mx-auto max-w-7xl px-3 py-6 sm:px-4">
      <nav aria-label="Trilha de navegação" className="mb-4 text-sm">
        <Link href="/" className="text-primary-text underline underline-offset-2">
          Início
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{titulo}</span>
      </nav>
      <div className="rounded-xl bg-card p-5 shadow-hairline">
        <h1 className="text-2xl font-bold">{titulo}</h1>
        <p className="num mt-1 text-sm text-muted-foreground" aria-live="polite">
          {resultado.total} Produtos encontrados
        </p>
      </div>
      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <details className="rounded-xl bg-card p-4 shadow-hairline lg:open" open>
          <summary className="tap cursor-pointer font-semibold">Filtros e ordenação</summary>
          <form action={base} className="mt-3 grid gap-4">
            <input type="hidden" name="busca" value={valor('busca')} />
            {!categoriaFixa && (
              <label className="grid gap-1 text-sm font-medium">
                Categoria
                <select name="categoriaId" defaultValue={valor('categoriaId')} className={campo}>
                  <option value="">Todas</option>
                  {categoriasPlanas(categorias).map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="grid gap-1 text-sm font-medium">
              Marca
              <input name="marca" maxLength={80} defaultValue={valor('marca')} className={campo} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Preço mínimo (centavos)
              <input
                type="number"
                min="0"
                step="1"
                name="precoMinCentavos"
                defaultValue={valor('precoMinCentavos')}
                className={campo}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Preço máximo (centavos)
              <input
                type="number"
                min="0"
                step="1"
                name="precoMaxCentavos"
                defaultValue={valor('precoMaxCentavos')}
                className={campo}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Nota mínima
              <select name="notaMinima" defaultValue={valor('notaMinima')} className={campo}>
                <option value="">Qualquer nota</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} ou mais
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-12 items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                name="emEstoque"
                value="true"
                defaultChecked={valor('emEstoque') === 'true'}
                className="size-5"
              />
              Somente em Estoque
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Ordenar por
              <select
                name="ordenacao"
                defaultValue={valor('ordenacao') || 'RELEVANCIA'}
                className={campo}
              >
                <option value="RELEVANCIA">Relevância</option>
                <option value="MENOR_PRECO">Menor preço</option>
                <option value="MAIOR_PRECO">Maior preço</option>
                <option value="MAIS_BEM_AVALIADOS">Mais bem avaliados</option>
                <option value="NOVIDADES">Novidades</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Produtos por página
              <select name="size" defaultValue={valor('size') || '20'} className={campo}>
                {[10, 20, 50].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button className="tap rounded-lg bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary-hover">
              Aplicar filtros
            </button>
            <Link
              className={botao}
              href={
                categoriaFixa
                  ? base
                  : valor('busca')
                    ? `/busca?busca=${encodeURIComponent(valor('busca'))}`
                    : '/busca'
              }
            >
              Limpar filtros
            </Link>
          </form>
        </details>
        <section aria-label="Lista de Produtos">
          {resultado.itens.length ? (
            <div className="grid gap-4 min-[480px]:grid-cols-2 xl:grid-cols-3">
              {resultado.itens.map((p) => (
                <CardProdutoVitrine key={p.id} produto={p} />
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-card p-6 shadow-hairline">
              <h2 className="text-xl font-semibold">Nenhum Produto encontrado</h2>
              <p className="mt-2 text-muted-foreground">Tente outro termo ou ajuste os filtros.</p>
              {resultado.sugestoes.length > 0 && (
                <div className="mt-4">
                  <p className="font-medium">Sugestões de busca:</p>
                  <ul>
                    {resultado.sugestoes.map((s) => (
                      <li key={s}>
                        <Link
                          className="tap inline-flex items-center text-primary-text underline"
                          href={`/busca?busca=${encodeURIComponent(s)}`}
                        >
                          {s}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Link className={`${botao} mt-4`} href={base}>
                Limpar filtros
              </Link>
            </div>
          )}
          {resultado.total > 0 && (
            <nav
              aria-label="Paginação de resultados"
              className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 shadow-hairline"
            >
              <p className="num">
                Página {resultado.page} de {paginas}
              </p>
              <div className="flex gap-2">
                {resultado.page > 1 && (
                  <Link className={botao} href={paginaHref(resultado.page - 1)}>
                    Anterior
                  </Link>
                )}
                {resultado.page < paginas && (
                  <Link className={botao} href={paginaHref(resultado.page + 1)}>
                    Próxima
                  </Link>
                )}
              </div>
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}
