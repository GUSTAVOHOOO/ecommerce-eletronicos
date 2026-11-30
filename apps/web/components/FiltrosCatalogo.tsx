'use client';

import type { FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export interface OpcaoCategoriaFiltro { id: string; nome: string; slug: string; subcategorias?: ReadonlyArray<{ id: string; nome: string; slug: string }>; }
export interface FiltrosCatalogoProps { categorias: readonly OpcaoCategoriaFiltro[]; caminhoBase?: string; ocultarCategoria?: boolean; marcasSugeridas?: readonly string[]; }
export const ORDENACOES_CATALOGO = [['RELEVANCIA', 'Relevância'], ['MENOR_PRECO', 'Menor preço'], ['MAIOR_PRECO', 'Maior preço'], ['MAIS_BEM_AVALIADOS', 'Mais bem avaliados'], ['NOVIDADES', 'Novidades']] as const;
const SELECT = 'tap mt-1 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground transition-colors duration-[120ms] ease-snappy';

export function FiltrosCatalogo({ categorias, caminhoBase = '/busca', ocultarCategoria = false, marcasSugeridas = [] }: FiltrosCatalogoProps) {
  const router = useRouter();
  const params = useSearchParams();
  const categoria = params.get('categoria') ?? '', marca = params.get('marca') ?? '', precoMin = params.get('precoMin') ?? '';
  const precoMax = params.get('precoMax') ?? '', notaMin = params.get('notaMin') ?? '', ordenacao = params.get('ordenacao') ?? 'RELEVANCIA';
  const emEstoque = params.get('emEstoque') === '1' || params.get('emEstoque') === 'true';

  function navegar(atualizacoes: Record<string, string | null>) {
    const proximo = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(atualizacoes)) { const limpo = v?.trim() ?? ''; if (!limpo) proximo.delete(k); else proximo.set(k, limpo); }
    proximo.set('page', '1');
    router.push(`${caminhoBase}?${proximo.toString()}`); // [ROTA-14]
  }
  function aoAplicar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    navegar({ marca: String(dados.get('marca') ?? ''), precoMin: String(dados.get('precoMin') ?? ''), precoMax: String(dados.get('precoMax') ?? '') });
  }
  function limparFiltros() {
    const proximo = new URLSearchParams();
    const q = params.get('q')?.trim();
    if (q) proximo.set('q', q);
    proximo.set('page', '1');
    router.push(`${caminhoBase}?${proximo.toString()}`);
  }

  return (
    <form key={`${marca}|${precoMin}|${precoMax}`} onSubmit={aoAplicar} aria-label="Filtros do catálogo" className="space-y-4 rounded-xl bg-card p-4 shadow-hairline">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">Filtrar e ordenar</h2>
        <button type="button" onClick={limparFiltros} className="tap rounded-lg px-2 text-xs font-semibold text-primary-text hover:bg-primary-soft">Limpar filtros</button>
      </div>
      <div>
        <label htmlFor="filtro-ordenacao" className="block text-sm font-medium text-foreground">Ordenar por</label>
        <select id="filtro-ordenacao" name="ordenacao" value={ordenacao} onChange={(e) => navegar({ ordenacao: e.target.value })} className={SELECT}>
          {ORDENACOES_CATALOGO.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
        </select>
      </div>
      {!ocultarCategoria && <div>
        <label htmlFor="filtro-categoria" className="block text-sm font-medium text-foreground">Categoria</label>
        <select id="filtro-categoria" name="categoria" value={categoria} onChange={(e) => navegar({ categoria: e.target.value || null })} className={SELECT}>
          <option value="">Todas as categorias</option>
          {categorias.map((c) => [<option key={c.id} value={c.slug}>{c.nome}</option>, ...(c.subcategorias ?? []).map((s) => <option key={s.id} value={s.slug}>{`${c.nome} › ${s.nome}`}</option>)])}
        </select>
      </div>}
      <div>
        <label htmlFor="filtro-marca" className="block text-sm font-medium text-foreground">Marca</label>
        <Input id="filtro-marca" name="marca" defaultValue={marca} list={marcasSugeridas.length > 0 ? 'marcas-catalogo' : undefined} placeholder="Ex.: VoltCore" className="mt-1" />
        {marcasSugeridas.length > 0 && <datalist id="marcas-catalogo">{marcasSugeridas.map((m) => <option key={m} value={m} />)}</datalist>}
      </div>
      <fieldset className="space-y-2 border-t border-border pt-3">
        <legend className="text-sm font-medium text-foreground">Faixa de preço (R$)</legend>
        <div className="grid grid-cols-2 gap-2">
          <div><label htmlFor="filtro-preco-min" className="block text-xs text-muted-foreground">Mínimo</label><Input id="filtro-preco-min" name="precoMin" type="number" min={0} inputMode="numeric" defaultValue={precoMin} placeholder="0" className="num mt-1" /></div>
          <div><label htmlFor="filtro-preco-max" className="block text-xs text-muted-foreground">Máximo</label><Input id="filtro-preco-max" name="precoMax" type="number" min={0} inputMode="numeric" defaultValue={precoMax} placeholder="8000" className="num mt-1" /></div>
        </div>
      </fieldset>
      <div>
        <label htmlFor="filtro-nota" className="block text-sm font-medium text-foreground">Nota média</label>
        <select id="filtro-nota" name="notaMin" value={notaMin} onChange={(e) => navegar({ notaMin: e.target.value || null })} className={SELECT}><option value="">Qualquer avaliação</option><option value="4.5">4,5 estrelas ou mais</option><option value="4">4 estrelas ou mais</option><option value="3">3 estrelas ou mais</option></select>
      </div>
      <label className="tap flex cursor-pointer items-center gap-3 rounded-lg border-t border-border px-2 pt-2 hover:bg-muted">
        <input type="checkbox" name="emEstoque" checked={emEstoque} onChange={(e) => navegar({ emEstoque: e.target.checked ? '1' : null })} className="size-4 accent-primary" /><span className="text-sm font-medium text-foreground">Somente em Estoque</span>
      </label>
      <Button type="submit" className="w-full">Aplicar filtros</Button>
    </form>
  );
}
