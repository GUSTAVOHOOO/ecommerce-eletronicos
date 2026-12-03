import { Suspense } from 'react';
import Link from 'next/link';
import { ClipboardList, LayoutDashboard, Package, ShoppingCart } from 'lucide-react';
import { AlternadorTema } from '@/components/AlternadorTema';
import { BarraBusca, type CategoriaNavegacao } from '@/components/BarraBusca';
import { BadgeCarrinho, ContadorCarrinho } from '@/components/ContadorCarrinho';
import { SinoNotificacoes } from '@/components/notificacoes/SinoNotificacoes';
import { obterUsuarioOpcional } from '@/lib/dal';
import type { PapelConta } from '@/lib/schemas/conta';

interface CabecalhoVitrineProps {
  rotaAtiva?: 'inicio' | 'design-system' | 'conta' | 'enderecos' | 'busca' | 'categoria' | 'carrinho';
  categorias?: readonly CategoriaNavegacao[];
  clienteLogado?: boolean;
  papel?: PapelConta;
  quantidadeCarrinho?: number;
}

const CLASSE_LINK_PAPEL =
  'tap inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted md:px-3';

function LinkAtalhoPapel({ papel }: { papel: PapelConta }) {
  if (papel === 'ADMINISTRADOR') {
    return (
      <Link href="/admin" prefetch={false} className={CLASSE_LINK_PAPEL}>
        <LayoutDashboard aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
        <span>Painel</span>
      </Link>
    );
  }
  if (papel === 'OPERADOR_LOGISTICO') {
    return (
      <Link href="/operacao/pedidos" prefetch={false} className={CLASSE_LINK_PAPEL}>
        <ClipboardList aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
        <span>Operação</span>
      </Link>
    );
  }
  return (
    <Link
      href="/pedidos"
      prefetch={false}
      className="tap hidden items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted md:inline-flex"
    >
      <ClipboardList aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
      <span>Meus pedidos</span>
    </Link>
  );
}

async function AtalhoPapelCabecalho() {
  let usuario: Awaited<ReturnType<typeof obterUsuarioOpcional>> = null;
  try { usuario = await obterUsuarioOpcional({ permitirTrocaSenhaObrigatoria: true }); } catch { usuario = null; }
  return usuario ? <LinkAtalhoPapel papel={usuario.papel} /> : null;
}

export function CabecalhoVitrine({ rotaAtiva = 'inicio', categorias = [], clienteLogado, papel, quantidadeCarrinho }: CabecalhoVitrineProps) {
  const badgeCarrinho = quantidadeCarrinho !== undefined ? <BadgeCarrinho quantidade={quantidadeCarrinho} />
    : rotaAtiva === 'design-system' ? <BadgeCarrinho quantidade={0} />
    : <Suspense fallback={<BadgeCarrinho quantidade={0} />}><ContadorCarrinho /></Suspense>;
  const atalhoPapel = papel ? <LinkAtalhoPapel papel={papel} />
    : clienteLogado !== false && rotaAtiva !== 'design-system' ? <Suspense fallback={null}><AtalhoPapelCabecalho /></Suspense>
    : null;

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
        {/* prefetch={false} evita baixar chunks do grupo (loja) na carga inicial de rotas fora da Home (como /design-system) */}
        <Link
          href="/"
          prefetch={false}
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
          className="ml-auto flex shrink-0 items-center gap-1"
        >
          {/* prefetch={false} evita baixar chunks do grupo (loja) na carga inicial de rotas fora da Home */}
          <Link
            href="/"
            prefetch={false}
            aria-current={rotaAtiva === 'inicio' ? 'page' : undefined}
            className="tap hidden items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted aria-[current=page]:bg-muted md:inline-flex"
          >
            <Package aria-hidden="true" className="size-4" strokeWidth={1.75} />
            <span>Vitrine</span>
          </Link>
          {atalhoPapel}
          <Link
            href="/carrinho"
            prefetch={false}
            aria-current={rotaAtiva === 'carrinho' ? 'page' : undefined}
            className="tap inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted aria-[current=page]:bg-muted md:px-3"
          >
            <ShoppingCart aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
            <span className="sr-only md:not-sr-only">Carrinho</span>{' '}
            {badgeCarrinho}
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-2 md:ml-2">
          {clienteLogado !== false && rotaAtiva !== 'design-system' ? (
            <Suspense fallback={null}><SinoNotificacoes /></Suspense>
          ) : null}
          <Link
            href="/conta"
            prefetch={false}
            aria-current={rotaAtiva === 'conta' || rotaAtiva === 'enderecos' ? 'page' : undefined}
            className="tap inline-flex items-center rounded-lg px-2 text-sm font-medium text-foreground hover:bg-muted aria-[current=page]:bg-muted"
          >
            Conta
          </Link>
          <AlternadorTema />
        </div>
      </div>

      <div className="border-t border-border bg-background">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-3 py-2 sm:px-4 lg:flex-row lg:items-center lg:gap-4">
          <BarraBusca categorias={categorias} className="lg:max-w-md" />
          {categorias.length > 0 && (
            <nav aria-label="Categorias principais" className="flex items-center gap-2 overflow-x-auto lg:flex-1">
              {categorias.map((categoria) => (
                <Link
                  key={categoria.slug}
                  href={`/categorias/${encodeURIComponent(categoria.slug)}`}
                  className="tap inline-flex shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"
                >
                  {categoria.nome}
                </Link>
              ))}
            </nav>
          )}
          <span className="hidden shrink-0 text-sm font-semibold text-primary-text xl:ml-auto xl:inline">
            Frete grátis acima de <span className="num">R$ 299,00</span>
          </span>
        </div>
      </div>
    </header>
  );
}
