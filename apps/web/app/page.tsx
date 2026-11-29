import Link from 'next/link';
import LayoutLoja from './(loja)/layout';
import { obterCategorias, buscarProdutos } from '@/lib/catalogo-listagem';
import { CardProdutoVitrine } from '@/components/CardProdutoVitrine';
export default async function PaginaInicial() {
  const [categorias, resultado] = await Promise.all([
    obterCategorias(),
    buscarProdutos({ size: 8 }),
  ]);
  return (
    <LayoutLoja>
      <main id="conteudo" className="mx-auto max-w-7xl px-3 py-6 sm:px-4">
        <section className="rounded-xl bg-card p-6 shadow-hairline sm:p-10">
          <p className="text-sm font-semibold text-primary-text">VOLT ELETRÔNICOS</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Tecnologia para o seu dia a dia
          </h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Explore o Catálogo, encontre Produtos e compare suas opções.
          </p>
          <Link
            href="/busca"
            className="tap mt-5 inline-flex items-center rounded-lg bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            Explorar Catálogo
          </Link>
        </section>
        <section className="mt-8" aria-labelledby="categorias">
          <h2 id="categorias" className="text-2xl font-semibold">
            Categorias
          </h2>
          {categorias.length ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {categorias
                .flatMap((c) => [c, ...c.subcategorias])
                .map((c) => (
                  <Link
                    className="tap inline-flex items-center rounded-lg bg-card px-4 font-medium shadow-hairline hover:bg-muted"
                    key={c.id}
                    href={`/categorias/${encodeURIComponent(c.slug)}`}
                  >
                    {c.nome}
                  </Link>
                ))}
            </div>
          ) : (
            <p className="mt-3 text-muted-foreground">Nenhuma Categoria disponível no momento.</p>
          )}
        </section>
        <section className="mt-10" aria-labelledby="destaques">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="destaques" className="text-2xl font-semibold">
              Produtos em destaque
            </h2>
            <Link
              className="tap inline-flex items-center px-2 font-semibold text-primary-text"
              href="/busca"
            >
              Ver Catálogo
            </Link>
          </div>
          {resultado.itens.length ? (
            <div className="mt-4 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-4">
              {resultado.itens.map((p) => (
                <CardProdutoVitrine key={p.id} produto={p} />
              ))}
            </div>
          ) : (
            <p className="mt-3 text-muted-foreground">
              Nenhum Produto disponível no momento. Explore as Categorias acima.
            </p>
          )}
        </section>
      </main>
    </LayoutLoja>
  );
}
