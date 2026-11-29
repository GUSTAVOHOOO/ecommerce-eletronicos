import { redirect } from 'next/navigation';
import { ListagemVitrine } from '@/components/ListagemVitrine';
import {
  buscarProdutos,
  categoriasPlanas,
  normalizarNome,
  obterCategorias,
  validarFiltros,
  type Parametros,
} from '@/lib/catalogo-listagem';
export default async function PaginaBusca({
  searchParams,
}: {
  searchParams: Promise<Parametros>;
}) {
  const params = await searchParams;
  const filtros = validarFiltros(params);
  if (!filtros.success)
    return (
      <main id="conteudo" className="mx-auto max-w-7xl p-6">
        <h1 className="text-2xl font-semibold">Filtros inválidos</h1>
        <p className="mt-2">Revise os parâmetros de busca e tente novamente.</p>
        <a className="tap mt-4 inline-flex items-center text-primary-text underline" href="/busca">
          Limpar filtros
        </a>
      </main>
    );
  const categorias = await obterCategorias();
  const termo = filtros.data.busca;
  if (termo && Object.keys(params).every((k) => k === 'busca')) {
    const categoria = categoriasPlanas(categorias).find(
      (c) => normalizarNome(c.nome) === normalizarNome(termo),
    );
    if (categoria) redirect(`/categorias/${encodeURIComponent(categoria.slug)}`);
  }
  const resultado = await buscarProdutos(filtros.data, 30);
  return (
    <ListagemVitrine
      titulo={termo ? `Resultados para “${termo}”` : 'Catálogo de Produtos'}
      categorias={categorias}
      resultado={resultado}
      params={params}
    />
  );
}
