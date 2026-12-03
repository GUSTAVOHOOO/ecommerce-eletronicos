import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PackageOpen } from 'lucide-react';
import { z } from 'zod';
import type { components } from '@loja/contrato';
import { alternarListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { CardProduto } from '@/components/CardProduto';
import { ChipsFiltrosAtivos } from '@/components/ChipsFiltrosAtivos';
import { FiltrosCatalogo } from '@/components/FiltrosCatalogo';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { requisitarApi } from '@/lib/api';
import { calcularUltimaPaginaValida, construirChipsFiltros, montarUrlCatalogo } from '@/lib/catalogo-url';
import { idsNaListaDesejos } from '@/lib/lista-desejos';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type CategoriaPublica = components['schemas']['CategoriaPublicaSaida'];
type BuscaProdutos = components['schemas']['BuscaProdutosSaida'];
const ORDENACAO_SCHEMA = z.enum(['RELEVANCIA', 'MENOR_PRECO', 'MAIOR_PRECO', 'MAIS_BEM_AVALIADOS', 'NOVIDADES']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const metadata: Metadata = { title: 'Busca no catálogo — Volt Eletrônicos', description: 'Busque e filtre eletrônicos por categoria, marca, preço, nota e disponibilidade.' };

const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const inteiro = (v: string | undefined, padrao: number, max?: number) => { const n = v && /^\d+$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= 1 && (max === undefined || n <= max) ? n : padrao; };
const numero = (v: string | undefined, min: number, max?: number, fator = 1) => { const n = v ? Number(v.replace(',', '.')) : NaN; return Number.isFinite(n) && n >= min && (max === undefined || n <= max) ? (fator === 1 ? n : Math.round(n * fator)) : undefined; };

export default async function PaginaBusca({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const bruto = await searchParams; // [ROTA-10]
  const q = primeiro(bruto.q ?? bruto.busca)?.slice(0, 200), cat = primeiro(bruto.categoria), marca = primeiro(bruto.marca)?.slice(0, 80);
  const precoMin = primeiro(bruto.precoMin), precoMax = primeiro(bruto.precoMax), notaMin = primeiro(bruto.notaMin);
  const emEstoque = primeiro(bruto.emEstoque) === '1' || primeiro(bruto.emEstoque) === 'true';
  const ordRes = ORDENACAO_SCHEMA.safeParse(primeiro(bruto.ordenacao)); // [ROTA-11]
  const ordenacao = ordRes.success ? ordRes.data : 'RELEVANCIA', page = inteiro(primeiro(bruto.page), 1), size = inteiro(primeiro(bruto.size), 12, 50);
  const base = { busca: q, marca, precoMinCentavos: numero(precoMin, 0, undefined, 100), precoMaxCentavos: numero(precoMax, 0, undefined, 100), notaMinima: numero(notaMin, 1, 5), emEstoque: emEstoque ? true : undefined, ordenacao, page, size };

  function carregarCat() {
    return requisitarApi({ metodo: 'get', caminho: '/categorias', next: { revalidate: 300, tags: ['categorias'] } }).then(({ dados }) => (Array.isArray(dados?.itens) ? dados.itens : []), () => [] as CategoriaPublica[]);
  }
  let categorias: CategoriaPublica[] = [], busca: BuscaProdutos = { itens: [], page, size, total: 0, sugestoes: [] };
  try {
    if (!cat || UUID_REGEX.test(cat)) {
      const [cats, res] = await Promise.all([carregarCat(), requisitarApi({ metodo: 'get', caminho: '/produtos', consulta: { ...base, categoriaId: cat }, next: { revalidate: 30, tags: ['catalogo'] } })]); // [API-07]
      categorias = cats; busca = res.dados;
    } else {
      categorias = await carregarCat();
      const catId = [...categorias, ...categorias.flatMap((c) => c.subcategorias)].find((i) => i.slug === cat || i.id === cat)?.id;
      busca = (await requisitarApi({ metodo: 'get', caminho: '/produtos', consulta: { ...base, categoriaId: catId }, next: { revalidate: 30, tags: ['catalogo'] } })).dados;
    }
  } catch (erro) { tratarErroDeLeitura(erro, '/busca'); }

  const paramsUrl = {
    q, categoria: cat, marca,
    precoMin: base.precoMinCentavos !== undefined ? precoMin : undefined,
    precoMax: base.precoMaxCentavos !== undefined ? precoMax : undefined,
    notaMin: base.notaMinima !== undefined ? notaMin : undefined,
    emEstoque: emEstoque ? '1' : undefined,
    ordenacao: ordenacao !== 'RELEVANCIA' ? ordenacao : undefined,
    size: size !== 12 ? String(size) : undefined,
  };
  const ultimaPagina = calcularUltimaPaginaValida(page, busca.total, busca.size || size);
  if (ultimaPagina !== null) redirect(montarUrlCatalogo('/busca', paramsUrl, ultimaPagina)); // [UC-CAT-01 5a]

  const marcas = [...new Set(busca.itens.map((p) => p.marca).filter(Boolean))];
  const chips = construirChipsFiltros({ caminhoBase: '/busca', parametros: paramsUrl, categorias });
  const temFiltros = chips.length > 0;
  const idsDesejos = busca.itens.length > 0 ? await idsNaListaDesejos() : new Set<string>();
  return (
    <div className="space-y-6">
      <header className="rounded-xl bg-card p-5 shadow-hairline">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{q ? `Resultados para "${q}"` : 'Catálogo de Produtos'}</h1>
        <p aria-live="polite" aria-atomic="true" className="num mt-1 text-sm text-muted-foreground">Exibindo {busca.itens.length} de {busca.total} {busca.total === 1 ? 'produto encontrado' : 'produtos encontrados'}</p>
        {busca.itens.length > 0 && <ChipsFiltrosAtivos chips={chips} hrefLimparTodos="/busca" className="mt-3" />}
      </header>
      <div className="grid gap-6 lg:grid-cols-12">
        <aside aria-label="Filtros do catálogo" className="lg:col-span-3"><Suspense fallback={null}><FiltrosCatalogo categorias={categorias} marcasSugeridas={marcas} /></Suspense></aside>
        <section aria-label="Lista de produtos" className="lg:col-span-9">
          {busca.itens.length > 0 ? (<>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{busca.itens.map((p) => <CardProduto key={p.id} produto={p} naListaDesejos={idsDesejos.has(p.id)} acaoAlternarDesejos={alternarListaDesejos} />)}</div>
            <PaginacaoExplicita paginaAtual={busca.page} totalItens={busca.total} itensPorPagina={busca.size} caminhoBase="/busca" parametros={paramsUrl} />
          </>) : (
            <div role="status" className="flex flex-col items-center rounded-xl bg-card p-8 text-center shadow-hairline">
              <PackageOpen aria-hidden="true" className="size-6 text-muted-foreground" strokeWidth={1.75} />
              <h2 className="mt-3 text-lg font-semibold text-foreground">{q ? `Nenhum produto encontrado para "${q}"` : 'Nenhum produto encontrado'}</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">Ajuste os filtros aplicados ou pesquise outro termo para voltar a ver produtos disponíveis.</p>
              <ChipsFiltrosAtivos chips={chips} className="mt-4 justify-center" />
              {busca.sugestoes.length > 0 && <div className="mt-4 flex flex-wrap justify-center gap-2">{busca.sugestoes.map((t) => <Link key={t} href={`/busca?${new URLSearchParams({ q: t }).toString()}`} className="tap inline-flex items-center rounded-lg bg-primary-soft px-4 text-sm font-semibold text-primary-text">{t}</Link>)}</div>}
              {temFiltros && <Link href="/busca" className="tap mt-4 inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Limpar filtros e ver catálogo</Link>}
              {categorias.length > 0 && (
                <div className="mt-5 w-full border-t border-border pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Categorias principais</p>
                  <div className="mt-2 flex flex-wrap justify-center gap-2">
                    {categorias.map((c) => <Link key={c.id} href={`/categorias/${encodeURIComponent(c.slug)}`} className="tap inline-flex items-center rounded-lg border border-border-strong px-4 text-sm font-medium text-foreground hover:bg-muted">{c.nome}</Link>)}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
