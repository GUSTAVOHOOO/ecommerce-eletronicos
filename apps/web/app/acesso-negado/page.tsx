import Link from 'next/link';

export default function AcessoNegado() {
  return (
    <main id="conteudo" className="mx-auto flex min-h-[60dvh] max-w-xl items-center px-4 py-12">
      <section className="w-full rounded-xl bg-card p-6 shadow-hairline">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Acesso negado</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Você não tem permissão para acessar esta página.
        </p>
        <Link
          href="/"
          className="tap mt-6 inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
        >
          Ir para a página inicial
        </Link>
      </section>
    </main>
  );
}
