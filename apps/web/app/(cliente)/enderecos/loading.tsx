// [API-10] [ROTA-21] Skeleton proporcional à tela Endereços de Entrega (CLS = 0).
export default function CarregandoEnderecos() {
  return (
    <>
      <div aria-hidden="true" className="h-[116px] border-b border-border bg-card" />
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-8">
        <section role="status" aria-busy="true" aria-label="Carregando Endereços de Entrega" className="space-y-4">
          <span className="sr-only">Carregando Endereços de Entrega...</span>
          <div aria-hidden="true" className="space-y-4">
            <div className="h-6 w-44 animate-pulse rounded bg-muted" />
            <div className="h-8 w-64 animate-pulse rounded-lg bg-muted" />
            <div className="flex items-center justify-between gap-2 pt-2">
              <div className="h-5 w-36 animate-pulse rounded bg-muted" />
              <div className="h-12 w-40 animate-pulse rounded-lg bg-muted" />
            </div>
            {[1, 2].map((item) => (
              <div key={item} className="space-y-3 rounded-xl bg-card p-4 shadow-hairline">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-5 w-32 animate-pulse rounded bg-muted" />
                  <div className="h-6 w-28 animate-pulse rounded-full bg-muted" />
                </div>
                <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
                <div className="flex flex-wrap gap-2 pt-1">
                  <div className="h-10 w-36 animate-pulse rounded-lg bg-muted" />
                  <div className="h-10 w-24 animate-pulse rounded-lg bg-muted" />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
