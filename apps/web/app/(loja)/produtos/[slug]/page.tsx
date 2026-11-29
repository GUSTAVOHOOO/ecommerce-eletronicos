import Link from 'next/link';
import { ApiError } from '@/lib/api-error';
import { moeda, obterAvaliacoes, obterProduto } from '@/lib/catalogo-detalhe';
import { SelecionarComparacao } from '@/components/SelecionarComparacao';
import { Galeria } from './Galeria';
import { Frete } from './Frete';
import { buscarProdutos } from '@/lib/catalogo-listagem';
import { CardProdutoVitrine } from '@/components/CardProdutoVitrine';

export default async function ProdutoPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pagina?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 220) return Indisponivel();
  let produto;
  try {
    produto = await obterProduto(slug);
  } catch (erro) {
    if (erro instanceof ApiError && erro.status === 404) return Indisponivel();
    throw erro;
  }
  const pagina = /^\d{1,6}$/.test(query.pagina ?? '') ? Math.max(1, Number(query.pagina)) : 1;
  let avaliacoes;
  try {
    avaliacoes = await obterAvaliacoes(produto.id, pagina);
  } catch {
    avaliacoes = null;
  }
  return (
    <main id="conteudo" className="mx-auto max-w-7xl px-4 py-8">
      <nav aria-label="Navegação estrutural" className="mb-5 text-sm text-muted-foreground">
        <Link href="/" className="underline">
          Início
        </Link>{' '}
        / {produto.categoriaNome} / {produto.nome}
      </nav>
      <div className="grid gap-8 lg:grid-cols-2">
        <Galeria imagens={produto.imagens} nome={produto.nome} />
        <section>
          <p className="text-sm text-muted-foreground">
            {produto.marca} · {produto.subcategoriaNome}
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">{produto.nome}</h1>
          <p className="mt-3 text-sm">
            {produto.notaMedia === null
              ? 'Ainda sem avaliações'
              : `${produto.notaMedia.toFixed(1)} de 5 · ${produto.totalAvaliacoes} avaliações`}
          </p>
          <div className="my-6 rounded-xl bg-card p-5 shadow-hairline">
            {produto.promocaoVigente && (
              <p className="text-sm text-muted-foreground line-through">
                De {moeda(produto.precoOriginalCentavos)}
              </p>
            )}
            <p className="text-3xl font-bold">{moeda(produto.precoAtualCentavos)}</p>
            <p className="text-sm text-muted-foreground">à vista no PIX ou boleto</p>
            <details className="mt-3">
              <summary className="min-h-12 cursor-pointer py-3 font-medium">
                Ver opções de parcelamento sem juros
              </summary>
              <ul className="space-y-1 text-sm">
                {produto.opcoesParcelamento.map((p) => (
                  <li key={p.parcelas}>
                    {p.parcelas}x de {moeda(p.valorParcelaCentavos)}
                    {p.valorPrimeiraParcelaCentavos !== p.valorParcelaCentavos &&
                      ` (primeira parcela ${moeda(p.valorPrimeiraParcelaCentavos)})`}{' '}
                    · total {moeda(p.totalCentavos)}
                  </li>
                ))}
              </ul>
            </details>
            <p
              className={`my-4 font-semibold ${produto.emEstoque ? 'text-success' : 'text-destructive'}`}
            >
              {produto.emEstoque ? 'Em estoque' : 'Esgotado'}
            </p>
            <Frete produtoId={produto.id} />
          </div>
          <SelecionarComparacao
            produtoId={produto.id}
            categoriaId={produto.categoriaId}
            nome={produto.nome}
          />
        </section>
      </div>
      <div className="mt-10 space-y-4">
        <section className="rounded-xl bg-card p-5 shadow-hairline">
          <h2 className="text-xl font-bold">Descrição</h2>
          <p className="mt-3 whitespace-pre-line">{produto.descricao}</p>
        </section>
        <section className="rounded-xl bg-card p-5 shadow-hairline">
          <div className="hidden lg:block">
            <h2 className="text-xl font-bold">Especificações técnicas</h2>
            <dl className="mt-3 divide-y divide-border">
              {produto.especificacoes
                .slice()
                .sort((a, b) => a.ordem - b.ordem)
                .map((e, i) => (
                  <div key={`${e.nome}-${i}`} className="grid gap-1 py-3 sm:grid-cols-2">
                    <dt className="text-muted-foreground">{e.nome}</dt>
                    <dd>{e.valor}</dd>
                  </div>
                ))}
            </dl>
          </div>
          <details className="lg:hidden">
            <summary className="min-h-12 cursor-pointer text-xl font-bold">
              Especificações técnicas
            </summary>
            <dl className="mt-3 divide-y divide-border">
              {produto.especificacoes
                .slice()
                .sort((a, b) => a.ordem - b.ordem)
                .map((e, i) => (
                  <div key={`${e.nome}-${i}`} className="grid gap-1 py-3 sm:grid-cols-2">
                    <dt className="text-muted-foreground">{e.nome}</dt>
                    <dd>{e.valor}</dd>
                  </div>
                ))}
            </dl>
          </details>
        </section>
        <section className="rounded-xl bg-card p-5 shadow-hairline">
          <h2 className="text-xl font-bold">Garantia</h2>
          <p className="mt-3">Garantia legal: {produto.garantiaLegalDias} dias.</p>
          <p>
            Garantia contratual:{' '}
            {produto.garantiaContratualMeses
              ? `${produto.garantiaContratualMeses} meses`
              : 'não informada'}
            .
          </p>
        </section>
        <section id="avaliacoes" className="rounded-xl bg-card p-5 shadow-hairline">
          <h2 className="text-xl font-bold">Avaliações</h2>
          {!avaliacoes ? (
            <p className="mt-3" role="alert">
              Não foi possível carregar as avaliações.{' '}
              <Link className="underline" href={`/produtos/${slug}?pagina=${pagina}#avaliacoes`}>
                Tentar novamente
              </Link>
            </p>
          ) : avaliacoes.itens.length === 0 ? (
            <p className="mt-3">Nenhuma avaliação nesta página.</p>
          ) : (
            <ul className="divide-y divide-border">
              {avaliacoes.itens.map((a) => (
                <li key={a.id} className="py-4">
                  <p className="font-semibold">
                    {a.autorNome} · {a.nota} de 5
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {new Date(a.criadoEm).toLocaleDateString('pt-BR')}
                  </p>
                  {a.comentario && <p className="mt-2 whitespace-pre-line">{a.comentario}</p>}
                </li>
              ))}
            </ul>
          )}
          {avaliacoes && (
            <nav aria-label="Paginação de avaliações" className="mt-3 flex gap-4">
              {pagina > 1 && (
                <Link
                  className="min-h-12 py-3 underline"
                  href={`?pagina=${pagina - 1}#avaliacoes`}
                >
                  Anterior
                </Link>
              )}
              {pagina * avaliacoes.size < avaliacoes.total && (
                <Link
                  className="min-h-12 py-3 underline"
                  href={`?pagina=${pagina + 1}#avaliacoes`}
                >
                  Próxima
                </Link>
              )}
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}
async function Indisponivel() {
  let sugestoes: Awaited<ReturnType<typeof buscarProdutos>>['itens'] = [];
  try {
    sugestoes = (await buscarProdutos({ page: 1, size: 4, ordenacao: 'NOVIDADES' })).itens;
  } catch {
    /* A mensagem principal permanece disponível se o catálogo falhar. */
  }
  return (
    <main id="conteudo" className="mx-auto max-w-7xl px-4 py-12">
      <h1 className="text-2xl font-bold">Produto indisponível</h1>
      <p className="mt-2">Este produto não está disponível no momento.</p>
      <Link className="mt-4 inline-flex min-h-12 items-center underline" href="/">
        Voltar à loja
      </Link>
      {sugestoes.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xl font-bold">Conheça outros produtos</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {sugestoes.map((produto) => (
              <CardProdutoVitrine key={produto.id} produto={produto} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
