import Link from 'next/link';
import { ArrowRight, CheckCircle2, PackageOpen, ShieldCheck, Truck, Zap } from 'lucide-react';
import type { components } from '@loja/contrato';
import { alternarListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { CardProduto } from '@/components/CardProduto';
import { Badge } from '@/components/ui/badge';
import { requisitarApi } from '@/lib/api';
import { idsNaListaDesejos } from '@/lib/lista-desejos';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type CategoriaPublica = components['schemas']['CategoriaPublicaSaida'];
type ProdutoResumo = components['schemas']['ProdutoResumoSaida'];

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatarBrl = (centavos: number) => BRL.format(centavos / 100);

const CONDICOES_LOJA = [
  { titulo: 'Frete grátis acima de R$ 299,00', descricao: 'Simule o prazo por CEP na página do Produto antes do login.', Icone: Truck },
  { titulo: 'Até 12x sem juros no cartão', descricao: 'Parcela mínima de R$ 50,00 com preço à vista sempre em destaque.', Icone: CheckCircle2 },
  { titulo: 'PIX com confirmação imediata', descricao: 'Prazo de 30 min no PIX ou cartão e 3 dias no boleto.', Icone: Zap },
  { titulo: 'Garantia legal de 90 dias', descricao: 'Além da garantia contratual informada em cada Produto.', Icone: ShieldCheck },
] as const;

async function carregarCatalogoHome(): Promise<{ categorias: CategoriaPublica[]; produtos: ProdutoResumo[] }> {
  const [resCategorias, resProdutos] = await Promise.allSettled([
    requisitarApi({ metodo: 'get', caminho: '/categorias', next: { revalidate: 300, tags: ['categorias'] } }),
    requisitarApi({ metodo: 'get', caminho: '/produtos', consulta: { page: 1, size: 8, ordenacao: 'RELEVANCIA' }, next: { revalidate: 60, tags: ['catalogo'] } }),
  ]);
  if (resProdutos.status === 'rejected') tratarErroDeLeitura(resProdutos.reason, '/');
  const categorias = resCategorias.status === 'fulfilled' && Array.isArray(resCategorias.value.dados?.itens) ? resCategorias.value.dados.itens : [];
  const produtos = Array.isArray(resProdutos.value.dados?.itens) ? resProdutos.value.dados.itens : [];
  return { categorias, produtos };
}

export default async function PaginaInicialLoja() {
  const [{ categorias, produtos }, idsDesejos] = await Promise.all([carregarCatalogoHome(), idsNaListaDesejos()]);
  const destaque = produtos.find((item) => item.emPromocao && item.emEstoque) ?? produtos.find((item) => item.emEstoque) ?? produtos[0] ?? null;

  return (
    <div className="space-y-8">
      <section aria-labelledby="titulo-hero" className="rounded-xl bg-card p-5 shadow-hairline sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default">{destaque?.emPromocao ? 'Promoção vigente' : 'Catálogo oficial'}</Badge>
          <Badge variant={destaque && !destaque.emEstoque ? 'destructive' : 'success'}>
            {destaque ? (destaque.emEstoque ? 'Em Estoque' : 'Esgotado') : 'Frete transparente'}
          </Badge>
        </div>
        <h1 id="titulo-hero" className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {destaque ? destaque.nome : 'Hardware e eletrônicos com especificações claras'}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground sm:text-base">
          {destaque
            ? `${destaque.marca} · ${destaque.categoriaNome}. Preço à vista em BRL sempre em destaque e parcelamento transparente.`
            : 'Compare especificações técnicas, confira preços à vista em BRL e simule o frete por CEP antes do login.'}
        </p>
        {destaque && (
          <div className="mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            {destaque.emPromocao && destaque.precoOriginalCentavos > destaque.precoAtualCentavos && (
              <span className="num text-sm text-muted-foreground line-through"><span className="sr-only">De </span>{formatarBrl(destaque.precoOriginalCentavos)}</span>
            )}
            <span className="num text-3xl font-bold tracking-tight text-foreground">{formatarBrl(destaque.precoAtualCentavos)}</span>
            <span className="text-sm text-muted-foreground">à vista no PIX ou boleto</span>
          </div>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          {destaque && (
            <Link href={`/produtos/${encodeURIComponent(destaque.slug)}`} className="tap inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[background-color,transform] duration-[120ms] ease-snappy hover:bg-primary-hover active:scale-[0.98]">
              <span>Ver produto em destaque</span>
              <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.75} />
            </Link>
          )}
          <Link href="/busca" className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-5 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">Explorar catálogo</Link>
        </div>
      </section>

      <section aria-labelledby="titulo-condicoes">
        <h2 id="titulo-condicoes" className="sr-only">Condições da loja</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {CONDICOES_LOJA.map(({ titulo, descricao, Icone }) => (
            <div key={titulo} className="rounded-xl bg-card p-4 shadow-hairline">
              <div className="flex items-center gap-2 text-primary-text">
                <Icone aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />
                <p className="text-sm font-semibold text-foreground">{titulo}</p>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{descricao}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="categorias" aria-labelledby="titulo-categorias" className="scroll-mt-32">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="titulo-categorias" className="text-xl font-semibold tracking-tight text-foreground">Categorias em destaque</h2>
            <p className="text-sm text-muted-foreground">Catálogo organizado em dois níveis para encontrar Especificações com rapidez.</p>
          </div>
          <Link href="/busca" className="tap inline-flex items-center rounded-lg px-3 text-sm font-semibold text-primary-text hover:bg-primary-soft">Ver todo o catálogo</Link>
        </div>
        {categorias.length > 0 ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categorias.map((categoria) => (
              <article key={categoria.id} className="flex flex-col rounded-xl bg-card p-4 shadow-hairline">
                <h3 className="text-base font-semibold text-foreground">
                  <Link href={`/categorias/${encodeURIComponent(categoria.slug)}`} className="tap inline-flex items-center rounded-md hover:text-primary-text">{categoria.nome}</Link>
                </h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {categoria.subcategorias.map((sub) => (
                    <Link key={sub.id} href={`/categorias/${encodeURIComponent(sub.slug)}`} className="tap inline-flex items-center rounded-lg border border-border-strong px-3 text-sm text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">{sub.nome}</Link>
                  ))}
                  <Link href={`/categorias/${encodeURIComponent(categoria.slug)}`} className="tap inline-flex items-center rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-text">Ver todos em {categoria.nome}</Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-xl bg-card p-4 text-sm text-muted-foreground shadow-hairline">Nenhuma categoria disponível no momento. Utilize a busca no topo para encontrar produtos.</p>
        )}
      </section>

      <section id="produtos-destaque" aria-labelledby="titulo-produtos" className="scroll-mt-32">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="titulo-produtos" className="text-xl font-semibold tracking-tight text-foreground">Produtos em destaque</h2>
            <p className="text-sm text-muted-foreground">Preços atualizados diretamente do catálogo oficial da loja.</p>
          </div>
          <Link href="/busca" className="tap inline-flex items-center rounded-lg px-3 text-sm font-semibold text-primary-text hover:bg-primary-soft">Abrir listagem com filtros</Link>
        </div>
        {produtos.length > 0 ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {produtos.map((produto) => <CardProduto key={produto.id} produto={produto} naListaDesejos={idsDesejos.has(produto.id)} acaoAlternarDesejos={alternarListaDesejos} />)}
          </div>
        ) : (
          <div role="status" className="mt-4 flex flex-col items-center rounded-xl bg-card p-8 text-center shadow-hairline">
            <PackageOpen aria-hidden="true" className="size-6 text-muted-foreground" strokeWidth={1.75} />
            <h3 className="mt-3 text-base font-semibold text-foreground">Nenhum produto disponível no momento</h3>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Novos produtos entram no catálogo em breve. Você também pode pesquisar termos específicos na busca.
            </p>
            <Link href="/busca" className="tap mt-4 inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover">Ir para a busca</Link>
          </div>
        )}
      </section>
    </div>
  );
}
