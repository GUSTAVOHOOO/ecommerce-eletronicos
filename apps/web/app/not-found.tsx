import Link from 'next/link';

export default function PaginaNaoEncontrada() {
  return (
    <main id="conteudo" className="mx-auto flex min-h-[60dvh] max-w-xl items-center px-4 py-12">
      <section className="w-full rounded-xl bg-card p-6 shadow-hairline">
        <p className="code text-xs font-semibold uppercase tracking-wide text-primary-text">
          404
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
          Página não encontrada
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          O endereço acessado não existe ou foi movido. Verifique o link ou volte ao início da loja.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            href="/"
            className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[background-color,transform] duration-[120ms] ease-snappy hover:bg-primary-hover active:scale-[0.98]"
          >
            Ir para a página inicial
          </Link>
        </div>
      </section>
    </main>
  );
}
