import { cache, Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { PackageOpen } from 'lucide-react';
import { z } from 'zod';
import type { components } from '@loja/contrato';
import { alternarListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { CardProduto } from '@/components/CardProduto';
import { ChipsFiltrosAtivos } from '@/components/ChipsFiltrosAtivos';
import { FiltrosCatalogo } from '@/components/FiltrosCatalogo';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { calcularUltimaPaginaValida, construirChipsFiltros, montarUrlCatalogo } from '@/lib/catalogo-url';
import { idsNaListaDesejos } from '@/lib/lista-desejos';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type CategoriaPublica = components['schemas']['CategoriaPublicaSaida'];
type SubcategoriaPublica = components['schemas']['SubcategoriaPublicaSaida'];
type BuscaProdutos = components['schemas']['BuscaProdutosSaida'];
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type CategoriaResolvida =
  | { atual: CategoriaPublica; pai: null; subcategorias: CategoriaPublica['subcategorias'] }
  | { atual: SubcategoriaPublica; pai: CategoriaPublica; subcategorias: readonly [] };

const SLUG_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ORDENACAO_SCHEMA = z.enum(['RELEVANCIA', 'MENOR_PRECO', 'MAIOR_PRECO', 'MAIS_BEM_AVALIADOS', 'NOVIDADES']);
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const inteiro = (v: string | undefined, padrao: number, max?: number) => { const n = v && /^\d+$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= 1 && (max === undefined || n <= max) ? n : padrao; };
const numero = (v: string | undefined, min: number, max?: number, fator = 1) => { const n = v ? Number(v.replace(',', '.')) : NaN; return Number.isFinite(n) && n >= min && (max === undefined || n <= max) ? (fator === 1 ? n : Math.round(n * fator)) : undefined; };

const carregarCategorias = cache(async (): Promise<CategoriaPublica[]> => {
  const { dados } = await requisitarApi({ metodo: 'get', caminho: '/categorias', next: { revalidate: 300, tags: ['categorias'] } });
  return Array.isArray(dados?.itens) ? dados.itens : [];
});

function encontrarCategoria(categorias: readonly CategoriaPublica[], slug: string): CategoriaResolvida | null {
  for (const cat of categorias) {
    if (cat.slug === slug) return { atual: cat, pai: null, subcategorias: cat.subcategorias };
    const sub = cat.subcategorias.find((s) => s.slug === slug);
    if (sub) return { atual: sub, pai: cat, subcategorias: [] };
  }
  return null;
}

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { slug } = await params; // [ROTA-10]
  if (!SLUG_VALIDO.test(slug) || slug.length > 220) return { title: 'Categoria não encontrada' };
  try {
    const resolvida = encontrarCategoria(await carregarCategorias(), slug);
    if (!resolvida) return { title: 'Categoria não encontrada' };
    const { atual, pai } = resolvida;
    return {
      title: pai ? `${atual.nome} — ${pai.nome}` : atual.nome,
      description: pai ? `Explore produtos de ${atual.nome} em ${pai.nome} com filtros, preço à vista em BRL e entrega transparente.` : `Explore produtos da categoria ${atual.nome} com filtros, preço à vista em BRL e entrega transparente.`,
    };
  } catch (erro) {
    return { title: ehApiError(erro) && erro.status === 404 ? 'Categoria não encontrada' : 'Categoria' };
  }
}

export default async function PaginaCategoria({ params, searchParams }: Props) {
  const [{ slug }, bruto] = await Promise.all([params, searchParams]); // [ROTA-10]
  if (!SLUG_VALIDO.test(slug) || slug.length > 220) notFound(); // [ROTA-11] [ROTA-12]

  const rotaAtual = `/categorias/${encodeURIComponent(slug)}`;
  let categorias: CategoriaPublica[] = [];
  try { categorias = await carregarCategorias(); } catch (erro) { tratarErroDeLeitura(erro, rotaAtual); }
  const resolvida = encontrarCategoria(categorias, slug);
  if (!resolvida) notFound(); // [ROTA-12]

  const marca = primeiro(bruto.marca)?.slice(0, 80), precoMin = primeiro(bruto.precoMin), precoMax = primeiro(bruto.precoMax), notaMin = primeiro(bruto.notaMin);
  const emEstoque = primeiro(bruto.emEstoque) === '1' || primeiro(bruto.emEstoque) === 'true';
  const ordRes = ORDENACAO_SCHEMA.safeParse(primeiro(bruto.ordenacao)); // [ROTA-11]
  const ordenacao = ordRes.success ? ordRes.data : 'RELEVANCIA', page = inteiro(primeiro(bruto.page), 1), size = inteiro(primeiro(bruto.size), 12, 50);

  const precoMinCentavos = numero(precoMin, 0, undefined, 100), precoMaxCentavos = numero(precoMax, 0, undefined, 100), notaMinima = numero(notaMin, 1, 5);
  let busca: BuscaProdutos = { itens: [], page, size, total: 0, sugestoes: [] };
  try {
    busca = (await requisitarApi({
      metodo: 'get',
      caminho: '/produtos',
      consulta: { categoriaId: resolvida.atual.id, marca, precoMinCentavos, precoMaxCentavos, notaMinima, emEstoque: emEstoque ? true : undefined, ordenacao, page, size },
      next: { revalidate: 60, tags: ['catalogo'] },
    })).dados;
  } catch (erro) { tratarErroDeLeitura(erro, rotaAtual); }

  const caminhoBase = `/categorias/${encodeURIComponent(resolvida.atual.slug)}`;
  const paramsUrl = { marca, precoMin: precoMinCentavos !== undefined ? precoMin : undefined, precoMax: precoMaxCentavos !== undefined ? precoMax : undefined, notaMin: notaMinima !== undefined ? notaMin : undefined, emEstoque: emEstoque ? '1' : undefined, ordenacao: ordenacao !== 'RELEVANCIA' ? ordenacao : undefined, size: size !== 12 ? String(size) : undefined };
  const ultimaPagina = calcularUltimaPaginaValida(page, busca.total, busca.size || size);
  if (ultimaPagina !== null) redirect(montarUrlCatalogo(caminhoBase, paramsUrl, ultimaPagina)); // [UC-CAT-01 5a]

  const marcas = [...new Set(busca.itens.map((p) => p.marca).filter(Boolean))];
  const chips = construirChipsFiltros({ caminhoBase, parametros: paramsUrl, ocultarCategoria: true });
  const temFiltros = chips.length > 0;
  const idsDesejos = busca.itens.length > 0 ? await idsNaListaDesejos() : new Set<string>();

  return (
    <div className="space-y-6">
      <nav aria-label="Trilha de navegação">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li><Link href="/" className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted hover:text-foreground">Início</Link></li>
          <li aria-hidden="true">/</li>
          {resolvida.pai && (<><li><Link href={`/categorias/${encodeURIComponent(resolvida.pai.slug)}`} className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted hover:text-foreground">{resolvida.pai.nome}</Link></li><li aria-hidden="true">/</li></>)}
          <li aria-current="page" className="px-2 font-semibold text-foreground">{resolvida.atual.nome}</li>
        </ol>
      </nav>
      <header className="rounded-xl bg-card p-5 shadow-hairline">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{resolvida.atual.nome}</h1>
        <p aria-live="polite" aria-atomic="true" className="num mt-1 text-sm text-muted-foreground">Exibindo {busca.itens.length} de {busca.total} {busca.total === 1 ? 'produto encontrado' : 'produtos encontrados'}</p>
        {resolvida.subcategorias.length > 0 && (
          <nav aria-label="Subcategorias" className="mt-3 flex flex-wrap gap-2">
            {resolvida.subcategorias.map((sub) => <Link key={sub.id} href={`/categorias/${encodeURIComponent(sub.slug)}`} className="tap inline-flex items-center rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">{sub.nome}</Link>)}
          </nav>
        )}
        {busca.itens.length > 0 && <ChipsFiltrosAtivos chips={chips} hrefLimparTodos={caminhoBase} className="mt-3" />}
      </header>
      <div className="grid gap-6 lg:grid-cols-12">
        <aside aria-label="Filtros do catálogo" className="lg:col-span-3"><Suspense fallback={null}><FiltrosCatalogo categorias={categorias} caminhoBase={caminhoBase} ocultarCategoria marcasSugeridas={marcas} /></Suspense></aside>
        <section aria-label="Lista de produtos" className="lg:col-span-9">
          {busca.itens.length > 0 ? (<>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{busca.itens.map((p) => <CardProduto key={p.id} produto={p} naListaDesejos={idsDesejos.has(p.id)} acaoAlternarDesejos={alternarListaDesejos} />)}</div>
            <PaginacaoExplicita paginaAtual={busca.page} totalItens={busca.total} itensPorPagina={busca.size} caminhoBase={caminhoBase} parametros={paramsUrl} />
          </>) : (
            <div role="status" className="flex flex-col items-center rounded-xl bg-card p-8 text-center shadow-hairline">
              <PackageOpen aria-hidden="true" className="size-6 text-muted-foreground" strokeWidth={1.75} />
              <h2 className="mt-3 text-lg font-semibold text-foreground">Nenhum produto encontrado em {resolvida.atual.nome}</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">{temFiltros ? 'Ajuste ou limpe os filtros aplicados para voltar a ver produtos disponíveis nesta categoria.' : 'Ainda não há produtos ativos disponíveis nesta categoria no momento.'}</p>
              <ChipsFiltrosAtivos chips={chips} className="mt-4 justify-center" />
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {temFiltros && <Link href={caminhoBase} className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Limpar filtros da categoria</Link>}
                <Link href="/busca" className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground hover:bg-muted">Explorar catálogo</Link>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
