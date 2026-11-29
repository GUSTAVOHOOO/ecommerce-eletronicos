import { notFound } from 'next/navigation';
import { ListagemVitrine } from '@/components/ListagemVitrine';
import {
  buscarProdutos,
  categoriasPlanas,
  obterCategorias,
  validarFiltros,
  type Parametros,
} from '@/lib/catalogo-listagem';
export default async function PaginaCategoria({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Parametros>;
}) {
  const [{ slug }, consulta, categorias] = await Promise.all([
    params,
    searchParams,
    obterCategorias(),
  ]);
  const categoria = categoriasPlanas(categorias).find((c) => c.slug === slug);
  if (!categoria) notFound();
  const filtros = validarFiltros(consulta);
  if (
    !filtros.success ||
    (filtros.success && filtros.data.categoriaId && filtros.data.categoriaId !== categoria.id)
  )
    return (
      <main id="conteudo" className="mx-auto max-w-7xl p-6">
        <h1 className="text-2xl font-semibold">Filtros inválidos</h1>
        <p className="mt-2">Revise os parâmetros e tente novamente.</p>
        <a
          className="tap mt-4 inline-flex items-center text-primary-text underline"
          href={`/categorias/${encodeURIComponent(slug)}`}
        >
          Limpar filtros
        </a>
      </main>
    );
  const resultado = await buscarProdutos({ ...filtros.data, categoriaId: categoria.id });
  return (
    <ListagemVitrine
      titulo={categoria.nome}
      categorias={categorias}
      resultado={resultado}
      params={consulta}
      categoriaFixa={slug}
    />
  );
}
