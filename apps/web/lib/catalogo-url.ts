export interface CategoriaFiltroResumo {
  id: string;
  nome: string;
  slug: string;
  subcategorias?: ReadonlyArray<{ id: string; nome: string; slug: string }>;
}

export interface ParametrosCatalogoUrl {
  q?: string;
  categoria?: string;
  marca?: string;
  precoMin?: string;
  precoMax?: string;
  notaMin?: string;
  emEstoque?: string;
  ordenacao?: string;
  size?: string;
}

export type ChaveFiltroCatalogo = 'q' | 'categoria' | 'marca' | 'precoMin' | 'precoMax' | 'notaMin' | 'emEstoque';

export interface ChipFiltroAtivo {
  chave: ChaveFiltroCatalogo;
  rotulo: string;
  hrefRemover: string;
}

export function montarUrlCatalogo(caminhoBase: string, parametros: ParametrosCatalogoUrl, pagina?: number): string {
  const qs = new URLSearchParams();
  for (const [chave, valor] of Object.entries(parametros)) if (valor) qs.set(chave, valor);
  if (pagina !== undefined) qs.set('page', String(pagina));
  const consulta = qs.toString();
  return consulta ? `${caminhoBase}?${consulta}` : caminhoBase;
}

export function calcularUltimaPaginaValida(paginaPedida: number, totalItens: number, itensPorPagina: number): number | null {
  if (totalItens <= 0) return null;
  const totalPaginas = Math.max(1, Math.ceil(totalItens / Math.max(1, itensPorPagina)));
  return paginaPedida > totalPaginas ? totalPaginas : null;
}

function resolverRotuloCategoria(valor: string, categorias: readonly CategoriaFiltroResumo[]): string {
  for (const cat of categorias) {
    if (cat.slug === valor || cat.id === valor) return cat.nome;
    const sub = cat.subcategorias?.find((item) => item.slug === valor || item.id === valor);
    if (sub) return `${cat.nome} › ${sub.nome}`;
  }
  return valor;
}

export function construirChipsFiltros(opcoes: {
  caminhoBase: string;
  parametros: ParametrosCatalogoUrl;
  categorias?: readonly CategoriaFiltroResumo[];
  ocultarCategoria?: boolean;
}): ChipFiltroAtivo[] {
  const { caminhoBase, parametros, categorias = [], ocultarCategoria = false } = opcoes;
  const chips: ChipFiltroAtivo[] = [];
  const adicionar = (chave: ChaveFiltroCatalogo, rotulo: string) => {
    chips.push({ chave, rotulo, hrefRemover: montarUrlCatalogo(caminhoBase, { ...parametros, [chave]: undefined }) });
  };

  if (parametros.q) adicionar('q', `Busca: "${parametros.q}"`);
  if (!ocultarCategoria && parametros.categoria) adicionar('categoria', `Categoria: ${resolverRotuloCategoria(parametros.categoria, categorias)}`);
  if (parametros.marca) adicionar('marca', `Marca: ${parametros.marca}`);
  if (parametros.precoMin) adicionar('precoMin', `Preço mín.: R$ ${parametros.precoMin}`);
  if (parametros.precoMax) adicionar('precoMax', `Preço máx.: R$ ${parametros.precoMax}`);
  if (parametros.notaMin) adicionar('notaMin', `Nota ${parametros.notaMin.replace('.', ',')}+`);
  if (parametros.emEstoque) adicionar('emEstoque', 'Em Estoque');
  return chips;
}
