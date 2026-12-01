import Link from 'next/link';
import { CLS_BTN_OUTLINE, CLS_BTN_PRIMARIO } from '@/components/estados/erro-util';
import { Card } from '@/components/ui/card';

const CATEGORIAS_ATALHO = [
  ['Informática', 'informatica'],
  ['Celulares', 'celulares'],
  ['Áudio', 'audio'],
  ['Monitores', 'monitores'],
  ['Periféricos', 'perifericos'],
  ['Armazenamento', 'armazenamento'],
] as const;

export default function PaginaNaoEncontrada() {
  return (
    <main id="conteudo" className="mx-auto flex min-h-[60dvh] max-w-2xl items-center px-4 py-12">
      <Card className="w-full gap-0 p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="code text-xs font-semibold uppercase tracking-wide text-primary-text">404</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Página não encontrada</h1>
          </div>
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-text">
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /><path d="M9 9l4 4m0-4-4 4" /></svg>
          </span>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">O endereço acessado não existe ou foi movido. Verifique o link, busque pelo que procura ou acesse uma das Categorias abaixo.</p>
        <form action="/busca" method="get" role="search" className="mt-5">
          <label htmlFor="busca-404" className="block text-sm font-medium text-foreground">Buscar no catálogo</label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input id="busca-404" name="q" type="search" autoComplete="off" enterKeyHint="search" placeholder="Ex.: notebook, fone bluetooth, monitor 4K..." className="tap min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-base text-foreground placeholder:text-muted-foreground" />
            <button type="submit" className={`${CLS_BTN_PRIMARIO} shrink-0`}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <span>Buscar Produtos</span>
            </button>
          </div>
        </form>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/" className={CLS_BTN_PRIMARIO}>Ir para a página inicial</Link>
          <Link href="/busca" className={CLS_BTN_OUTLINE}>Ver todo o catálogo</Link>
          <Link href="/contato" className={CLS_BTN_OUTLINE}>Canais de contato</Link>
        </div>
        <div className="mt-6 border-t border-border pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Explorar por Categoria</p>
          <nav aria-label="Categorias sugeridas na página 404" className="mt-2 flex flex-wrap gap-2">
            {CATEGORIAS_ATALHO.map(([nome, slug]) => (
              <Link key={slug} href={`/categorias/${slug}`} className="tap inline-flex items-center rounded-lg bg-muted px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-soft hover:text-primary-text">{nome}</Link>
            ))}
          </nav>
        </div>
      </Card>
    </main>
  );
}
