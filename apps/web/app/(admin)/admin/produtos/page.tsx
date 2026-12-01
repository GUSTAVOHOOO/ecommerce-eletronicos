import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { Badge } from '@/components/ui/badge';
import { listarCategoriasAdmin, listarProdutosAdmin } from '@/lib/admin-catalogo';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { alternarStatusProdutoAdmin } from './actions';

export const metadata: Metadata = { title: 'Produtos — Painel do Administrador', description: 'Gerenciamento de produtos do catálogo da Volt Eletrônicos.' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const parsePagina = (v: string | undefined) => { const n = v && /^\d+$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };
const ERROS_LISTA: Record<string, string> = { 'sem-imagem': 'Envie pelo menos uma imagem antes de ativar este produto.', 'nao-encontrado': 'Produto não encontrado.', operacao: 'Não foi possível alterar o status do produto.' };
const BTN = 'tap inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-border-strong bg-card px-2.5 text-xs font-semibold text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const INPUT_FILTRO = 'min-h-12 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground';

async function alternarStatusNaLista(fd: FormData) {
  'use server';
  const res = await alternarStatusProdutoAdmin(String(fd.get('id') ?? ''), fd.get('ativar') === 'true', String(fd.get('slug') ?? '') || undefined);
  if (!res.ok) redirect(`/admin/produtos?erro=${res.codigo === 'PRODUTO_SEM_IMAGEM' ? 'sem-imagem' : res.codigo === 'RECURSO_NAO_ENCONTRADO' ? 'nao-encontrado' : 'operacao'}`);
}

export default async function AdminProdutosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/produtos' });
  const bruto = await searchParams, q = primeiro(bruto.q) || undefined, categoriaId = z.uuid().safeParse(primeiro(bruto.categoriaId)).data, ativoParam = primeiro(bruto.ativo);
  const ativo = ativoParam === 'true' ? true : ativoParam === 'false' ? false : undefined, abaixoParam = primeiro(bruto.abaixoEstoqueMinimo), abaixoEstoqueMinimo = abaixoParam === 'true' || abaixoParam === '1' ? true : undefined;
  const erroMsg = ERROS_LISTA[primeiro(bruto.erro) ?? ''];
  const [lista, { itens: categorias }] = await Promise.all([listarProdutosAdmin({ q, categoriaId, ativo, abaixoEstoqueMinimo, page: parsePagina(primeiro(bruto.page)), retorno: '/admin/produtos' }), listarCategoriasAdmin('/admin/produtos')]);
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Produtos</h1><p className="mt-1 text-sm text-muted-foreground">Produtos nunca são excluídos (RN-CAT-07). Ativação exige ao menos 1 imagem (RN-CAT-05).</p></div><Link href="/admin/produtos/novo" prefetch={false} className="tap inline-flex shrink-0 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Novo produto</Link></div>
      {erroMsg && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{erroMsg}</p>}
      <form key={[q ?? '', categoriaId ?? '', ativo === undefined ? '' : String(ativo), abaixoEstoqueMinimo ? '1' : ''].join('|')} method="GET" action="/admin/produtos" aria-label="Filtros de produtos" className="grid gap-3 rounded-xl bg-card p-4 shadow-hairline md:grid-cols-12">
        <div className="md:col-span-4"><label htmlFor="busca-produtos" className="block text-sm font-medium text-foreground">Buscar</label><input id="busca-produtos" name="q" type="search" defaultValue={q ?? ''} placeholder="Nome ou marca" className={`${INPUT_FILTRO} mt-1`} /></div>
        <div className="md:col-span-3"><label htmlFor="filtro-categoria" className="block text-sm font-medium text-foreground">Subcategoria</label><select id="filtro-categoria" name="categoriaId" defaultValue={categoriaId ?? ''} className={`${INPUT_FILTRO} mt-1`}><option value="">Todas</option>{categorias.filter((c) => c.subcategorias.length > 0).map((c) => <optgroup key={c.id} label={c.nome}>{c.subcategorias.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</optgroup>)}</select></div>
        <div className="md:col-span-2"><label htmlFor="filtro-ativo" className="block text-sm font-medium text-foreground">Situação</label><select id="filtro-ativo" name="ativo" defaultValue={ativoParam === 'true' || ativoParam === 'false' ? ativoParam : ''} className={`${INPUT_FILTRO} mt-1`}><option value="">Todos</option><option value="true">Ativos</option><option value="false">Desativados</option></select></div>
        <div className="flex items-end md:col-span-3"><label className="tap flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground"><input type="checkbox" name="abaixoEstoqueMinimo" value="true" defaultChecked={Boolean(abaixoEstoqueMinimo)} className="size-4 accent-primary" /><span>Estoque mínimo</span></label></div>
        <div className="flex flex-wrap gap-2 md:col-span-12"><button type="submit" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Filtrar</button><Link href="/admin/produtos" prefetch={false} className={BTN}>Limpar</Link></div>
      </form>
      <p aria-live="polite" aria-atomic="true" className="num text-sm text-muted-foreground">Mostrando {lista.itens.length} de {lista.total} {lista.total === 1 ? 'produto' : 'produtos'}</p>
      {lista.itens.length === 0 ? <section role="status" className="rounded-xl bg-card p-8 text-center shadow-hairline"><p className="text-base font-semibold text-foreground">Nenhum produto encontrado</p><p className="mt-1 text-sm text-muted-foreground">Ajuste os filtros ou cadastre um novo produto.</p></section> : (<>
        <div role="region" aria-label="Tabela de Produtos do catálogo" tabIndex={0} className="overflow-x-auto rounded-xl bg-card shadow-hairline"><table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-3 font-semibold">Produto e Marca</th><th className="px-3 py-3 font-semibold">Subcategoria</th><th className="px-3 py-3 font-semibold">Preço</th><th className="px-3 py-3 font-semibold">Estoque / Mín.</th><th className="px-3 py-3 font-semibold">Imagens</th><th className="px-3 py-3 font-semibold">Situação</th><th className="px-3 py-3 font-semibold">Ações</th></tr></thead>
          <tbody className="divide-y divide-border">{lista.itens.map((p) => (<tr key={p.id}><td className="px-3 py-3"><Link href={`/admin/produtos/${p.id}`} prefetch={false} className="font-semibold text-primary-text hover:underline">{p.nome}</Link><p className="text-xs text-muted-foreground">{p.marca}</p></td><td className="px-3 py-3 text-muted-foreground">{p.categoriaNome} › {p.subcategoriaNome}</td><td className="num px-3 py-3 font-medium text-foreground">{p.promocaoVigente ? <><span className="text-primary-text">{formatarCentavosBrl(p.promocaoVigente.precoPromocionalCentavos)}</span> <span className="text-xs text-muted-foreground line-through">{formatarCentavosBrl(p.precoCentavos)}</span></> : formatarCentavosBrl(p.precoCentavos)}</td><td className="num px-3 py-3"><span className={p.abaixoEstoqueMinimo ? 'font-semibold text-warning' : 'text-foreground'}>{p.estoque} / {p.estoqueMinimo}</span>{p.abaixoEstoqueMinimo && <Badge variant="warning" className="ml-2">Baixo</Badge>}</td><td className="num px-3 py-3 text-foreground">{p.imagens.length}</td><td className="px-3 py-3"><Badge variant={p.ativo ? 'success' : 'secondary'}>{p.ativo ? 'Ativo' : 'Desativado'}</Badge></td><td className="px-3 py-3"><div className="flex flex-wrap items-center gap-2 lg:flex-nowrap"><Link href={`/admin/produtos/${p.id}`} prefetch={false} className={BTN}>Editar</Link><Link href={`/admin/produtos/${p.id}/estoque`} prefetch={false} className={BTN}>Estoque</Link><Link href={`/admin/produtos/${p.id}/promocoes`} prefetch={false} className={BTN}>Promoções</Link><form action={alternarStatusNaLista}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="ativar" value={p.ativo ? 'false' : 'true'} /><input type="hidden" name="slug" value={p.slug} /><button type="submit" className={BTN}>{p.ativo ? 'Desativar' : 'Ativar'}</button></form></div></td></tr>))}</tbody>
        </table></div>
        <PaginacaoExplicita paginaAtual={lista.page} totalItens={lista.total} itensPorPagina={lista.size} caminhoBase="/admin/produtos" parametros={{ q, categoriaId, ativo: ativo === undefined ? undefined : String(ativo), abaixoEstoqueMinimo: abaixoEstoqueMinimo ? 'true' : undefined }} rotulo={{ singular: 'produto', plural: 'produtos' }} />
      </>)}
    </div>
  );
}