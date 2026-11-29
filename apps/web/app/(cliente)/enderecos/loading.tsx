export default function Loading() {
  return (
    <main
      id="conteudo"
      aria-busy="true"
      aria-label="Carregando Endereços de Entrega"
      className="mx-auto max-w-3xl space-y-4 px-4 py-8"
    >
      <div className="h-8 w-64 rounded bg-muted" />
      <div className="h-40 rounded-lg bg-muted" />
    </main>
  );
}
