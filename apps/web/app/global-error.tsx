'use client';

// [PROD-05] Tratamento de erro fatal do layout raiz em pt-BR.
export default function ErroGlobal({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <main className="mx-auto flex min-h-dvh max-w-xl items-center px-4 py-12">
          <section role="alert" className="w-full rounded-xl bg-card p-6 shadow-hairline">
            <h1 className="text-2xl font-semibold tracking-tight">
              Algo inesperado aconteceu
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Não foi possível iniciar a página agora. Tente recarregar a aplicação.
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={() => retry()}
                className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                Tentar de novo
              </button>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
