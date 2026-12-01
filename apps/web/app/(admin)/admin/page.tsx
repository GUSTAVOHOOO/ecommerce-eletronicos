import type { Metadata } from 'next';
import Link from 'next/link';
import { BadgeStatusPedido, STATUS_PEDIDO_META, STATUS_PEDIDO_ORDEM } from '@/components/pedido/BadgeStatusPedido';
import { obterPainelAdmin } from '@/lib/admin-painel';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';

export const metadata: Metadata = { title: 'Dashboard — Painel do Administrador', description: 'Indicadores operacionais da Volt Eletrônicos.' };
const BARRA = { AGUARDANDO_PAGAMENTO: 'bg-chart-5', PAGO: 'bg-chart-1', EM_SEPARACAO: 'bg-chart-4', ENVIADO: 'bg-chart-2', ENTREGUE: 'bg-chart-3', CANCELADO: 'bg-destructive' } as const;
const BTN = 'tap inline-flex items-center rounded-lg border border-border-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted';
const CARD = 'rounded-xl bg-card p-4 shadow-hairline';
const pctFmt = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

export default async function AdminPainelPage() {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin' });
  const painel = await obterPainelAdmin('/admin');
  const ticketMedio = Number.isSafeInteger(painel.ticketMedioMesCentavos) && painel.ticketMedioMesCentavos >= 0 ? painel.ticketMedioMesCentavos : 0;
  const mapaStatus = new Map(painel.pedidosPorStatus.map((c) => [c.status, c.quantidade]));
  const distribuicao = STATUS_PEDIDO_ORDEM.map((status) => ({ status, quantidade: mapaStatus.get(status) ?? 0 }));
  const totalPedidos = distribuicao.reduce((acc, i) => acc + i.quantidade, 0);
  const totalEstoque = painel.produtosAbaixoEstoqueMinimo.length;
  const temAtraso = painel.totalPedidosAtrasados > 0, temOcor = painel.totalOcorrenciasAbertas > 0;
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Painel do Administrador</h1><p className="mt-1 text-sm text-muted-foreground">Indicadores operacionais da loja (UC-ADM-11).</p></div>
      <section aria-label="Indicadores principais" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <article className={CARD}><p className="text-xs font-medium text-muted-foreground">Receita do dia (menos Estornos)</p><p className="num mt-1 text-2xl font-semibold text-foreground">{formatarCentavosBrl(painel.receitaDiaCentavos)}</p></article>
        <article className={CARD}><p className="text-xs font-medium text-muted-foreground">Receita do mês (menos Estornos)</p><p className="num mt-1 text-2xl font-semibold text-foreground">{formatarCentavosBrl(painel.receitaMesCentavos)}</p></article>
        <article className={CARD}><p className="text-xs font-medium text-muted-foreground">Ticket médio do mês</p><p className="num mt-1 text-2xl font-semibold text-foreground">{formatarCentavosBrl(ticketMedio)}</p><p className="mt-1 text-xs text-muted-foreground">{ticketMedio === 0 ? 'Sem pedidos pagos no mês' : 'Receita líquida ÷ Pedidos pagos'}</p></article>
        <article className={temAtraso ? 'rounded-xl border border-warning-strong bg-warning-soft p-4' : CARD}><p className={temAtraso ? 'text-xs font-semibold text-warning' : 'text-xs font-medium text-muted-foreground'}>Pedidos atrasados (&gt; 2 dias úteis)</p><p className={temAtraso ? 'num mt-1 text-2xl font-semibold text-warning' : 'num mt-1 text-2xl font-semibold text-foreground'}>{painel.totalPedidosAtrasados}</p><div className="mt-2"><Link href="/admin/pedidos?atrasado=true" prefetch={false} className={BTN}>Ver pedidos atrasados</Link></div></article>
        <article className={temOcor ? 'rounded-xl border border-destructive bg-destructive-soft p-4' : CARD}><p className={temOcor ? 'text-xs font-semibold text-destructive' : 'text-xs font-medium text-muted-foreground'}>Ocorrências abertas</p><p className={temOcor ? 'num mt-1 text-2xl font-semibold text-destructive' : 'num mt-1 text-2xl font-semibold text-foreground'}>{painel.totalOcorrenciasAbertas}</p><div className="mt-2"><Link href="/admin/ocorrencias?status=ABERTA" prefetch={false} className={BTN}>Ver ocorrências abertas</Link></div></article>
      </section>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section aria-labelledby="h-status" className="min-w-0 rounded-xl bg-card p-5 shadow-hairline xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="h-status" className="text-base font-semibold text-foreground">Pedidos por Status</h2><span className="num text-xs font-medium text-muted-foreground">{totalPedidos} {totalPedidos === 1 ? 'pedido' : 'pedidos'}</span></div>
          {totalPedidos === 0 && <p className="mt-2 text-sm text-muted-foreground">Ainda não há pedidos registrados no período.</p>}
          <ul aria-label="Distribuição de Pedidos por Status" className="mt-4 space-y-3">
            {distribuicao.map(({ status, quantidade }) => { const pct = totalPedidos > 0 ? Math.round((quantidade / totalPedidos) * 1000) / 10 : 0; return (
              <li key={status} className="rounded-lg border border-border bg-background p-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><BadgeStatusPedido status={status} /><div className="flex items-center gap-3"><span className="num text-sm font-semibold text-foreground">{quantidade} ({pctFmt(pct)})</span><Link href={`/admin/pedidos?status=${status}`} prefetch={false} className={BTN}>Filtrar {STATUS_PEDIDO_META[status].rotulo}</Link></div></div>
                <div aria-hidden="true" className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${BARRA[status]}`} style={{ width: `${pct}%` }} /></div>
              </li>
            ); })}
          </ul>
        </section>
        <section aria-labelledby="h-estoque" className="min-w-0 rounded-xl bg-card p-5 shadow-hairline xl:col-span-5">
          <div className="flex items-center justify-between gap-2"><h2 id="h-estoque" className="text-base font-semibold text-foreground">Produtos abaixo do Estoque Mínimo</h2><span className="num rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning">{totalEstoque} {totalEstoque === 1 ? 'alerta' : 'alertas'}</span></div>
          {totalEstoque === 0 ? <p className="mt-4 text-sm text-muted-foreground">Nenhum produto no ou abaixo do estoque mínimo.</p> : (
            <ul aria-label="Produtos abaixo do Estoque Mínimo" className="mt-4 space-y-3">
              {painel.produtosAbaixoEstoqueMinimo.map((p) => { const critico = p.estoque < p.estoqueMinimo; return (
                <li key={p.id} className="rounded-lg border border-border bg-background p-3">
                  <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-sm font-semibold text-foreground">{p.nome}</p><p className="num mt-0.5 text-xs text-muted-foreground">Estoque: <strong className={critico ? 'text-destructive' : 'text-warning'}>{p.estoque} un.</strong> · Mínimo: {p.estoqueMinimo} un.</p></div><span className={critico ? 'shrink-0 rounded-full bg-destructive-soft px-2 py-0.5 text-xs font-semibold text-destructive' : 'shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning'}>{p.estoque === 0 ? 'Esgotado' : critico ? 'Crítico' : 'No limite'}</span></div>
                  <div className="mt-2"><Link href={`/admin/produtos/${p.id}/estoque`} prefetch={false} className={BTN}>Ajustar estoque</Link></div>
                </li>
              ); })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
