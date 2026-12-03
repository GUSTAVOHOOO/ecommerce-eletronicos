import type { Metadata } from 'next';
import Link from 'next/link';
import { GestorPromocoes } from '@/components/admin/GestorPromocoes';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { detalharProdutoAdmin } from '@/lib/admin-catalogo';
import { agoraServidorMs, listarPromocoesProdutoAdmin } from '@/lib/admin-promocoes';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';

export const metadata: Metadata = { title: 'Promoções do Produto — Painel do Administrador', description: 'Gerencie promoções vigentes, futuras e encerradas de um produto (UC-ADM-04).' };
const parsePagina = (v: string | string[] | undefined) => { const s = (Array.isArray(v) ? v[0] : v)?.trim(), n = s && /^\d+$/.test(s) ? Number(s) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };
const LINK = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted';

export default async function AdminProdutoPromocoesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params, retorno = `/admin/produtos/${id}/promocoes`;
  await exigirPapel('ADMINISTRADOR', { retorno });
  const [produto, promocoes] = await Promise.all([detalharProdutoAdmin(id, retorno), listarPromocoesProdutoAdmin(id, { page: parsePagina((await searchParams).page), retorno })]);
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Promoções — {produto.nome}</h1><p className="num mt-1 text-sm text-muted-foreground">Preço normal: <strong className="text-foreground">{formatarCentavosBrl(produto.precoCentavos)}</strong> · Vigência sem sobreposição (RN-PRC-01 e RN-PRC-02).</p></div><div className="flex flex-wrap gap-2"><Link href="/admin/produtos" prefetch={false} className={LINK}>Produtos</Link><Link href={`/admin/produtos/${produto.id}`} prefetch={false} className={LINK}>Editar produto</Link><Link href={`/admin/produtos/${produto.id}/estoque`} prefetch={false} className={LINK}>Estoque</Link></div></div>
      <GestorPromocoes produtoId={produto.id} precoNormalCentavos={produto.precoCentavos} promocoesIniciais={promocoes.itens} agoraMs={agoraServidorMs()} />
      <PaginacaoExplicita paginaAtual={promocoes.page} totalItens={promocoes.total} itensPorPagina={promocoes.size} caminhoBase={`/admin/produtos/${produto.id}/promocoes`} rotulo={{ singular: 'promoção', plural: 'promoções' }} />
    </div>
  );
}
