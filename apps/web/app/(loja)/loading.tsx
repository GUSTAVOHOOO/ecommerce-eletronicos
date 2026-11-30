export default function CarregandoLoja() {
  return (
    <section role="status" aria-busy="true" aria-label="Carregando catálogo" className="space-y-6">
      <span className="sr-only">Carregando catálogo de produtos...</span>
      <div aria-hidden="true" className="h-10 w-64 animate-pulse rounded-lg bg-muted" />
      <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[1, 2, 3, 4, 5, 6, 7, 8].map((item) => (
          <div key={item} className="flex flex-col rounded-xl bg-card p-4 shadow-hairline">
            <div className="aspect-square w-full animate-pulse rounded-lg bg-muted" />
            <div className="mt-3 h-3 w-20 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-5 w-full animate-pulse rounded bg-muted" />
            <div className="mt-3 h-7 w-32 animate-pulse rounded bg-muted" />
            <div className="mt-auto flex gap-2 pt-3"><div className="h-12 flex-1 animate-pulse rounded-lg bg-muted" /><div className="h-12 w-24 animate-pulse rounded-lg bg-muted" /></div>
          </div>
        ))}
      </div>
    </section>
  );
}
