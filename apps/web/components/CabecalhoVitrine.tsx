import Link from 'next/link';
import { AlternadorTema } from '@/components/AlternadorTema';

export function CabecalhoVitrine({
  rotaAtiva,
}: {
  rotaAtiva?: 'inicio' | 'design-system' | 'conta';
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
        <Link
          href="/"
          aria-current={rotaAtiva === 'inicio' ? 'page' : undefined}
          className="tap inline-flex items-center gap-2 rounded-lg px-2 font-semibold hover:bg-muted"
        >
          <span
            aria-hidden="true"
            className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground"
          >
            V
          </span>
          Volt Eletrônicos
        </Link>
        <nav aria-label="Navegação principal" className="ml-auto flex items-center gap-2">
          <Link
            className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted"
            href="/comparar"
          >
            Comparar
          </Link>
          <Link
            className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted"
            href="/conta"
            prefetch={false}
          >
            Conta
          </Link>
          <AlternadorTema />
        </nav>
        <form
          action="/busca"
          role="search"
          className="flex w-full gap-2 md:order-none md:ml-4 md:w-auto md:flex-1"
        >
          <label htmlFor="busca-catalogo" className="sr-only">
            Buscar Produtos
          </label>
          <input
            id="busca-catalogo"
            name="busca"
            type="search"
            maxLength={200}
            placeholder="Buscar no Catálogo"
            className="tap min-w-0 flex-1 rounded-lg border border-input bg-card px-3"
          />
          <button className="tap rounded-lg bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary-hover">
            Buscar
          </button>
        </form>
      </div>
    </header>
  );
}
