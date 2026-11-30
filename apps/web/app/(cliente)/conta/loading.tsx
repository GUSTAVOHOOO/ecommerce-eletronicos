// [API-10] [ROTA-21] Skeleton proporcional à tela Minha conta (CLS = 0).
export default function CarregandoConta() {
  return (
    <>
      <div aria-hidden="true" className="h-[116px] border-b border-border bg-card" />
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-8">
        <section role="status" aria-busy="true" aria-label="Carregando minha conta" className="space-y-6 rounded-xl bg-card p-6 shadow-hairline">
          <span className="sr-only">Carregando dados da conta...</span>
          <div aria-hidden="true" className="space-y-6">
            <div className="h-8 w-44 animate-pulse rounded-lg bg-muted" />
            <div className="space-y-3">
              {['w-52', 'w-64'].map((largura) => (
                <div key={largura} className="space-y-1.5">
                  <div className="h-4 w-16 animate-pulse rounded bg-muted" />
                  <div className={`h-5 ${largura} animate-pulse rounded bg-muted`} />
                </div>
              ))}
            </div>
            {[2, 3].map((campos) => (
              <div key={campos} className="space-y-4 border-t border-border pt-5">
                <div className="h-6 w-40 animate-pulse rounded bg-muted" />
                {Array.from({ length: campos }, (_, i) => (
                  <div key={i} className="h-11 w-full animate-pulse rounded-lg bg-muted" />
                ))}
                <div className="h-12 w-40 animate-pulse rounded-lg bg-muted" />
              </div>
            ))}
            <div className="border-t border-border pt-5"><div className="h-12 w-24 animate-pulse rounded-lg bg-muted" /></div>
          </div>
        </section>
      </main>
    </>
  );
}
