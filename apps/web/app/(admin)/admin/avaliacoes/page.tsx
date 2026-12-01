import type { Metadata } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { ListaModeracaoAvaliacoes } from '@/components/admin/ListaModeracaoAvaliacoes';
import { listarAvaliacoesAdmin, parsePaginaAvaliacoes } from '@/lib/admin-avaliacoes';
import { listarProdutosAdmin } from '@/lib/admin-catalogo';
import { exigirPapel } from '@/lib/dal';

export const metadata: Metadata = { title: 'Avaliações — Painel do Administrador', description: 'Moderação de avaliações de clientes (UC-ADM-10).' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const INPUT = 'min-h-12 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground';
const BTN = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground hover:bg-muted';

export default async function AdminAvaliacoesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/avaliacoes' });
  const bruto = await searchParams, visRaw = primeiro(bruto.visibilidade), notaRaw = primeiro(bruto.nota);
  const visibilidade = visRaw === 'visiveis' || visRaw === 'ocultas' ? visRaw : undefined;
  const nota = notaRaw && /^[1-5]$/.test(notaRaw) ? Number(notaRaw) : undefined;
  const produtoId = z.uuid().safeParse(primeiro(bruto.produtoId)).data, criadoDe = primeiro(bruto.criadoDe) || undefined, criadoAte = primeiro(bruto.criadoAte) || undefined;
  const [lista, produtos] = await Promise.all([listarAvaliacoesAdmin({ visibilidade, nota, produtoId, criadoDe, criadoAte, page: parsePaginaAvaliacoes(bruto.page), retorno: '/admin/avaliacoes' }), listarProdutosAdmin({ size: 50, retorno: '/admin/avaliacoes' })]);
  const opcoesProdutos = produtos.itens.map((p) => ({ id: p.id, nome: p.nome }));
  if (produtoId && !opcoesProdutos.some((p) => p.id === produtoId)) {
    const daLista = lista.itens.find((a) => a.produtoId === produtoId);
    if (daLista) opcoesProdutos.unshift({ id: daLista.produtoId, nome: daLista.produtoNome });
  }
  const chaveFiltros = [produtoId ?? '', visibilidade ?? '', nota ? String(nota) : '', criadoDe ?? '', criadoAte ?? ''].join('|');
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Moderação de Avaliações</h1><p className="mt-1 text-sm text-muted-foreground">Avaliações nunca são apagadas ou alteradas. Ocultar exige motivo visível ao autor e remove da nota média do produto (RN-AVA-04, RN-AVA-05).</p></div>
      <form key={chaveFiltros} method="GET" action="/admin/avaliacoes" aria-label="Filtros de avaliações" className="grid gap-3 rounded-xl bg-card p-4 shadow-hairline sm:grid-cols-12">
        <div className="sm:col-span-6 xl:col-span-4"><label htmlFor="filtro-produto" className="block text-sm font-medium text-foreground">Produto</label><select id="filtro-produto" name="produtoId" defaultValue={produtoId ?? ''} className={`${INPUT} mt-1`}><option value="">Todos</option>{opcoesProdutos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></div>
        <div className="sm:col-span-3 xl:col-span-2"><label htmlFor="filtro-visibilidade" className="block text-sm font-medium text-foreground">Visibilidade</label><select id="filtro-visibilidade" name="visibilidade" defaultValue={visibilidade ?? ''} className={`${INPUT} mt-1`}><option value="">Todas</option><option value="visiveis">Publicadas</option><option value="ocultas">Ocultas</option></select></div>
        <div className="sm:col-span-3 xl:col-span-2"><label htmlFor="filtro-nota" className="block text-sm font-medium text-foreground">Nota</label><select id="filtro-nota" name="nota" defaultValue={nota ? String(nota) : ''} className={`${INPUT} mt-1`}><option value="">Todas as notas</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={String(n)}>{n} {n === 1 ? 'estrela' : 'estrelas'}</option>)}</select></div>
        <div className="sm:col-span-6 xl:col-span-2"><label htmlFor="filtro-de" className="block text-sm font-medium text-foreground">De</label><input id="filtro-de" name="criadoDe" type="date" defaultValue={criadoDe ?? ''} className={`${INPUT} mt-1`} /></div>
        <div className="sm:col-span-6 xl:col-span-2"><label htmlFor="filtro-ate" className="block text-sm font-medium text-foreground">Até</label><input id="filtro-ate" name="criadoAte" type="date" defaultValue={criadoAte ?? ''} className={`${INPUT} mt-1`} /></div>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-12"><button type="submit" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Filtrar</button><Link href="/admin/avaliacoes" prefetch={false} className={BTN}>Limpar</Link></div>
      </form>
      <p aria-live="polite" className="num text-sm text-muted-foreground">Mostrando {lista.itens.length} de {lista.total} {lista.total === 1 ? 'avaliação' : 'avaliações'}</p>
      <ListaModeracaoAvaliacoes avaliacoes={lista.itens} />
      <PaginacaoExplicita paginaAtual={lista.page} totalItens={lista.total} itensPorPagina={lista.size} caminhoBase="/admin/avaliacoes" parametros={{ visibilidade, nota: nota ? String(nota) : undefined, produtoId, criadoDe, criadoAte }} rotulo={{ singular: 'avaliação', plural: 'avaliações' }} />
    </div>
  );
}
