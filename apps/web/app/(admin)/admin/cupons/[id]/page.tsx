import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { FormCupom } from '@/components/admin/FormCupom';
import { Badge } from '@/components/ui/badge';
import { detalharCupomAdmin, formatarDataBr, listarUsosCupomAdmin, parsePaginaBusca } from '@/lib/admin-cupons';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';

export const metadata: Metadata = { title: 'Detalhes do cupom — Painel do Administrador', description: 'Edição de cupom e histórico paginado de usos e devoluções (UC-ADM-05).' };

export default async function AdminCupomDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  await exigirPapel('ADMINISTRADOR', { retorno: `/admin/cupons/${id}` });
  const [cupom, usos] = await Promise.all([detalharCupomAdmin(id, `/admin/cupons/${id}`), listarUsosCupomAdmin(id, { page: parsePaginaBusca((await searchParams).page), retorno: `/admin/cupons/${id}` })]);
  return (
    <div className="space-y-5">
      <div><Link href="/admin/cupons" prefetch={false} className="tap inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted"><ArrowLeft aria-hidden="true" className="size-4" />Cupons</Link></div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><div className="flex flex-wrap items-center gap-2"><h1 className="code text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Cupom {cupom.codigo}</h1><Badge variant={cupom.ativo ? 'success' : 'secondary'}>{cupom.ativo ? 'Ativo' : 'Desativado'}</Badge></div><p className="mt-1 text-sm text-muted-foreground">Acompanhe usos ativos, devoluções em cancelamento (RN-PRC-14) e ajuste validade ou limite.</p></div>
        <div className="flex flex-wrap gap-3"><div className="rounded-xl bg-card px-4 py-3 shadow-hairline"><p className="text-xs font-medium text-muted-foreground">Usos ativos</p><p className="num text-2xl font-semibold text-foreground">{usos.totalUsosAtivos}</p></div><div className="rounded-xl bg-card px-4 py-3 shadow-hairline"><p className="text-xs font-medium text-muted-foreground">Devolvidos</p><p className="num text-2xl font-semibold text-warning">{usos.totalDevolvidos}</p></div><div className="rounded-xl bg-card px-4 py-3 shadow-hairline"><p className="text-xs font-medium text-muted-foreground">Limite</p><p className="num text-2xl font-semibold text-foreground">{cupom.limiteUsos ?? 'Sem limite'}</p></div></div>
      </div>
      <FormCupom cupomInicial={cupom} totalUsos={usos.total} />
      <section aria-labelledby="h-usos-cupom" className="rounded-xl bg-card p-5 shadow-hairline">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="h-usos-cupom" className="text-base font-semibold text-foreground">Histórico de usos e devoluções (RN-PRC-14)</h2><span className="num text-xs text-muted-foreground">{usos.total} registro(s)</span></div>
        {usos.itens.length === 0 ? <p role="status" className="mt-4 text-sm text-muted-foreground">Nenhum uso registrado para este cupom.</p> : <div role="region" aria-label="Tabela de usos do cupom" tabIndex={0} className="mt-4 overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[600px] text-left text-xs sm:text-sm"><thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-2.5 font-semibold">Pedido</th><th className="px-3 py-2.5 font-semibold">Cliente</th><th className="px-3 py-2.5 font-semibold">Desconto</th><th className="px-3 py-2.5 font-semibold">Aplicado em</th><th className="px-3 py-2.5 font-semibold">Situação / Devolução</th></tr></thead><tbody className="divide-y divide-border">{usos.itens.map((u) => (<tr key={u.id}><td className="num px-3 py-2.5 font-semibold text-foreground">#{u.numeroPedido}</td><td className="px-3 py-2.5 text-foreground">{u.clienteNome}</td><td className="num px-3 py-2.5 font-medium text-foreground">{formatarCentavosBrl(u.descontoCentavos)}</td><td className="num px-3 py-2.5 whitespace-nowrap text-muted-foreground"><time dateTime={u.criadoEm}>{formatarDataBr(u.criadoEm)}</time></td><td className="px-3 py-2.5">{u.devolvidoEm ? <Badge variant="warning">Devolvido em {formatarDataBr(u.devolvidoEm)}</Badge> : <Badge variant="success">Aplicado</Badge>}</td></tr>))}</tbody></table></div>}
        <PaginacaoExplicita paginaAtual={usos.page} totalItens={usos.total} itensPorPagina={usos.size} caminhoBase={`/admin/cupons/${id}`} rotulo={{ singular: 'uso', plural: 'usos' }} />
      </section>
    </div>
  );
}
