export default function CarregandoLoja() {
  return (
    <main
      id="conteudo"
      aria-label="Carregando Catálogo"
      aria-busy="true"
      className="mx-auto max-w-7xl px-4 py-8"
    >
      <div className="h-32 animate-pulse rounded-xl bg-muted" />
      <div className="mt-6 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-96 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    </main>
  );
}
