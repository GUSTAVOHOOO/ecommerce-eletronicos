import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { FormMovimentacaoEstoque } from '@/components/admin/FormMovimentacaoEstoque';
import { Badge } from '@/components/ui/badge';
import { detalharProdutoAdmin } from '@/lib/admin-catalogo';
import { listarMovimentacoesEstoqueAdmin, type TipoMovimentacaoEstoque } from '@/lib/admin-estoque';
import { exigirPapel } from '@/lib/dal';

export const metadata: Metadata = { title: 'Estoque do produto — Painel do Administrador', description: 'Saldo atual, alerta de estoque mínimo e histórico imutável de movimentações.' };
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const fmtData = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : DATA_BR.format(d); };
const parsePag = (v: string | string[] | undefined) => { const s = Array.isArray(v) ? v[0] : v; const n = s && /^\d+$/.test(s) ? Number(s) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };
const TIPO_META: Record<TipoMovimentacaoEstoque, { rotulo: string; variant: 'success' | 'warning' | 'default' | 'secondary' }> = { ENTRADA: { rotulo: 'Entrada', variant: 'success' }, RESERVA: { rotulo: 'Reserva', variant: 'warning' }, DEVOLUCAO: { rotulo: 'Devolução', variant: 'default' }, AJUSTE: { rotulo: 'Ajuste', variant: 'secondary' } };
const LINK_SEC = 'tap inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted';

export default async function AdminEstoqueProdutoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  await exigirPapel('ADMINISTRADOR', { retorno: `/admin/produtos/${id}/estoque` });
  const page = parsePag((await searchParams).page);
  const [produto, ledger] = await Promise.all([detalharProdutoAdmin(id, `/admin/produtos/${id}/estoque`), listarMovimentacoesEstoqueAdmin(id, { page, retorno: `/admin/produtos/${id}/estoque` })]);
  const emAlerta = ledger.estoqueAtual <= ledger.estoqueMinimo, esgotado = ledger.estoqueAtual === 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2"><Link href="/admin/produtos" prefetch={false} className={LINK_SEC}><ArrowLeft aria-hidden="true" className="size-4" />Produtos</Link><Link href={`/admin/produtos/${id}`} prefetch={false} className={LINK_SEC}>Editar produto</Link><Link href={`/admin/produtos/${id}/promocoes`} prefetch={false} className={LINK_SEC}>Promoções</Link></div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Estoque: {produto.nome}</h1><p className="mt-1 text-sm text-muted-foreground">{produto.marca} · Movimentações são permanentes e somente leitura (RN-EST-02). Erros são corrigidos com nova movimentação de ajuste.</p></div>
        <div className="flex flex-wrap gap-3">
          <div className="rounded-xl bg-card px-4 py-3 shadow-hairline"><p className="text-xs font-medium text-muted-foreground">Estoque atual</p><p className={`num text-2xl font-semibold ${esgotado ? 'text-destructive' : emAlerta ? 'text-warning' : 'text-foreground'}`}>{ledger.estoqueAtual} un.</p></div>
          <div className="rounded-xl bg-card px-4 py-3 shadow-hairline"><p className="text-xs font-medium text-muted-foreground">Estoque mínimo</p><p className="num text-2xl font-semibold text-foreground">{ledger.estoqueMinimo} un.</p></div>
        </div>
      </div>
      {emAlerta && <div role="status" className={`flex items-start gap-2.5 rounded-xl border p-4 text-sm font-medium ${esgotado ? 'border-destructive bg-destructive-soft text-destructive' : 'border-warning-strong bg-warning-soft text-warning'}`}><AlertTriangle aria-hidden="true" className="mt-0.5 size-5 shrink-0" /><span>{esgotado ? 'Alerta de estoque mínimo (RN-EST-06): produto esgotado com 0 unidades disponíveis.' : `Alerta de estoque mínimo (RN-EST-06): saldo atual (${ledger.estoqueAtual} un.) está igual ou abaixo do mínimo (${ledger.estoqueMinimo} un.).`}</span></div>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-4"><FormMovimentacaoEstoque produtoId={id} estoqueAtual={ledger.estoqueAtual} /></div>
        <section aria-labelledby="h-ledger" className="min-w-0 rounded-xl bg-card p-5 shadow-hairline xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="h-ledger" className="text-base font-semibold text-foreground">Histórico de Movimentações de Estoque (somente leitura)</h2><Badge variant="secondary">Imutável (RNF-CON-03)</Badge></div>
          {ledger.itens.length === 0 ? <p role="status" className="mt-4 text-sm text-muted-foreground">Nenhuma movimentação registrada para este produto.</p> : (
            <div role="region" aria-label="Tabela de Movimentações de Estoque" tabIndex={0} className="mt-4 overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[600px] text-left text-xs sm:text-sm">
              <thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-2.5 font-semibold">Data/Hora</th><th className="px-3 py-2.5 font-semibold">Tipo</th><th className="px-3 py-2.5 font-semibold">Qtd.</th><th className="px-3 py-2.5 font-semibold">Saldo</th><th className="px-3 py-2.5 font-semibold">Motivo</th><th className="px-3 py-2.5 font-semibold">Autor</th></tr></thead>
              <tbody className="divide-y divide-border">{ledger.itens.map((m) => (<tr key={m.id}><td className="num px-3 py-2.5 whitespace-nowrap text-muted-foreground"><time dateTime={m.criadoEm}>{fmtData(m.criadoEm)}</time></td><td className="px-3 py-2.5"><Badge variant={TIPO_META[m.tipo].variant}>{TIPO_META[m.tipo].rotulo}</Badge></td><td className={`num px-3 py-2.5 font-semibold ${m.quantidade > 0 ? 'text-success' : 'text-destructive'}`}>{m.quantidade > 0 ? `+${m.quantidade}` : m.quantidade}</td><td className="num px-3 py-2.5 font-medium text-foreground">{m.estoqueResultante}</td><td className="px-3 py-2.5 text-foreground">{m.motivo}</td><td className="px-3 py-2.5 text-muted-foreground">{m.autorNome ?? 'Sistema'}</td></tr>))}</tbody>
            </table></div>
          )}
          <PaginacaoExplicita paginaAtual={ledger.page} totalItens={ledger.total} itensPorPagina={ledger.size} caminhoBase={`/admin/produtos/${id}/estoque`} rotulo={{ singular: 'movimentação', plural: 'movimentações' }} />
        </section>
      </div>
    </div>
  );
}
