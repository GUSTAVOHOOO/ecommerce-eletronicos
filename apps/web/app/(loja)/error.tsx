'use client';
export default function ErroLoja({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <main id="conteudo" className="mx-auto max-w-xl p-6">
      <section role="alert" className="rounded-xl bg-card p-6 shadow-hairline">
        <h1 className="text-2xl font-semibold">Não foi possível carregar o Catálogo</h1>
        <p className="mt-2 text-muted-foreground">Tente novamente em instantes.</p>
        <button
          onClick={retry}
          className="tap mt-4 rounded-lg bg-primary px-4 font-semibold text-primary-foreground"
        >
          Tentar de novo
        </button>
      </section>
    </main>
  );
}
