import Link from 'next/link';
import { Package, ShoppingCart, Sparkles } from 'lucide-react';
import { AlternadorTema } from '@/components/AlternadorTema';

interface CabecalhoVitrineProps {
  rotaAtiva?: 'inicio' | 'design-system' | 'conta';
}

export function CabecalhoVitrine({ rotaAtiva = 'inicio' }: CabecalhoVitrineProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2 sm:px-4">
        <Link
          href="/"
          aria-current={rotaAtiva === 'inicio' ? 'page' : undefined}
          className="tap inline-flex min-w-0 items-center gap-2 rounded-lg px-2 font-semibold tracking-tight text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"
        >
          <span
            aria-hidden="true"
            className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground"
          >
            V
          </span>
          <span className="truncate text-sm sm:text-base">Volt Eletrônicos</span>
        </Link>

        <nav
          aria-label="Navegação principal"
          className="ml-auto hidden shrink-0 items-center gap-1 md:flex"
        >
          <Link
            href="/"
            aria-current={rotaAtiva === 'inicio' ? 'page' : undefined}
            className="tap inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted aria-[current=page]:bg-muted"
          >
            <Package aria-hidden="true" className="size-4" strokeWidth={1.75} />
            <span>Vitrine</span>
          </Link>
          <Link
            href="/design-system"
            aria-current={rotaAtiva === 'design-system' ? 'page' : undefined}
            className="tap inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted aria-[current=page]:bg-muted"
          >
            <Sparkles aria-hidden="true" className="size-4" strokeWidth={1.75} />
            <span>Design System</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground">
            <ShoppingCart aria-hidden="true" className="size-4" strokeWidth={1.75} />
            <span>Carrinho</span>
            <span className="num rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
              0
            </span>
          </span>
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-2">
          <Link
            href={rotaAtiva === 'design-system' ? '/' : '/design-system'}
            className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-xs font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted md:hidden"
          >
            {rotaAtiva === 'design-system' ? 'Vitrine' : 'Tokens'}
          </Link>
          <Link
            href="/conta"
            prefetch={false}
            aria-current={rotaAtiva === 'conta' ? 'page' : undefined}
            className="tap inline-flex items-center rounded-lg px-2 text-sm font-medium text-foreground hover:bg-muted aria-[current=page]:bg-muted"
          >
            Conta
          </Link>
          <AlternadorTema />
        </div>
      </div>

      {/* Faixa secundária de Categorias prevista para o Marco 1 (baseada em docs/prototipos/home.html) */}
      <div className="hidden border-t border-border bg-background/80 lg:block">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Categorias planejadas (Marco 1):</span>
          <span>Informática</span>
          <span>Celulares</span>
          <span>Áudio</span>
          <span>Armazenamento</span>
          <span className="ml-auto font-semibold text-primary-text">
            Frete grátis acima de <span className="num">R$ 299,00</span>
          </span>
        </div>
      </div>
    </header>
  );
}
