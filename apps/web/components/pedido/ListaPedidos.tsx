import Link from 'next/link';
import { PackageOpen } from 'lucide-react';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { BadgeStatusPedido, STATUS_PEDIDO_META, STATUS_PEDIDO_ORDEM } from '@/components/pedido/BadgeStatusPedido';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { FormaPagamento, PedidoResumoSaida, StatusPedido } from '@/lib/pedidos';

export interface ListaPedidosProps {
  pedidos: readonly PedidoResumoSaida[];
  statusAtivo?: StatusPedido;
  paginaAtual: number;
  totalItens: number;
  itensPorPagina: number;
}

const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const FORMA_PAG: Record<FormaPagamento, string> = { PIX: 'PIX', CARTAO_CREDITO: 'Cartão de crédito', BOLETO: 'Boleto bancário' };
const PILL_ATIVA = 'tap inline-flex items-center justify-center rounded-full border border-primary bg-primary-soft px-3.5 text-xs font-semibold text-primary-text transition-colors duration-[120ms] ease-snappy';
const PILL_BASE = 'tap inline-flex items-center justify-center rounded-full border border-border-strong bg-card px-3.5 text-xs font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const BTN_SEC = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const BTN_PRI = 'tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover';

export function ListaPedidos({ pedidos, statusAtivo, paginaAtual, totalItens, itensPorPagina }: ListaPedidosProps) {
  const ordenados = [...pedidos].sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.numero - a.numero);

  return (
    <div className="space-y-4">
      <section aria-label="Filtros de Pedidos" className="space-y-3 rounded-xl bg-card p-4 shadow-hairline">
        <p aria-live="polite" aria-atomic="true" className="num text-sm text-muted-foreground">Mostrando {ordenados.length} de {totalItens} {totalItens === 1 ? 'Pedido' : 'Pedidos'}</p>
        <nav aria-label="Filtrar por Status do Pedido" className="flex flex-wrap gap-2">
          <Link href="/pedidos" prefetch={false} aria-current={!statusAtivo ? 'page' : undefined} className={!statusAtivo ? PILL_ATIVA : PILL_BASE}>Todos</Link>
          {STATUS_PEDIDO_ORDEM.map((s) => (
            <Link key={s} href={`/pedidos?status=${s}`} prefetch={false} aria-current={statusAtivo === s ? 'page' : undefined} className={statusAtivo === s ? PILL_ATIVA : PILL_BASE}>{STATUS_PEDIDO_META[s].rotulo}</Link>
          ))}
        </nav>
      </section>

      {ordenados.length === 0 ? (
        <section role="status" className="rounded-xl bg-card p-8 text-center shadow-hairline">
          <PackageOpen aria-hidden="true" className="mx-auto size-6 text-muted-foreground" strokeWidth={1.75} />
          <h2 className="mt-3 text-lg font-semibold text-foreground">{statusAtivo ? 'Nenhum Pedido encontrado com este filtro' : 'Você ainda não fez nenhum Pedido'}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            {statusAtivo ? `Não há Pedidos com o status ${STATUS_PEDIDO_META[statusAtivo].rotulo}.` : 'Quando você finalizar uma compra na Volt Eletrônicos, o acompanhamento completo e o Histórico do Pedido aparecerão aqui.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {statusAtivo && <Link href="/pedidos" prefetch={false} className={BTN_SEC}>Limpar filtro</Link>}
            <Link href="/" className={BTN_PRI}>Explorar Produtos</Link>
          </div>
        </section>
      ) : (
        <>
          <ul aria-label="Lista de Pedidos" className="space-y-3">
            {ordenados.map((p) => (
              <li key={p.id} className="rounded-xl bg-card p-4 shadow-hairline sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="code text-base font-semibold text-foreground">#{p.numero}</span>
                      <BadgeStatusPedido status={p.status} />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      <time dateTime={p.criadoEm} className="num">{DATA_BR.format(new Date(p.criadoEm))}</time> · <span className="num">{p.totalItens}</span> {p.totalItens === 1 ? 'item' : 'itens'} · {FORMA_PAG[p.formaPagamento]}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-start gap-2 border-t border-border pt-3 sm:items-end sm:border-t-0 sm:pt-0">
                    <p className="num text-xl font-semibold tracking-tight text-foreground">{formatarCentavosBrl(p.totalCentavos)}</p>
                    <div className="flex flex-wrap gap-2">
                      {p.status === 'AGUARDANDO_PAGAMENTO' && <Link href={`/checkout/${p.id}/pagamento`} prefetch={false} className={BTN_PRI}>Pagar agora</Link>}
                      <Link href={`/pedidos/${p.id}`} prefetch={false} aria-label={`Ver detalhe do Pedido #${p.numero}`} className={BTN_SEC}>Ver detalhe</Link>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <PaginacaoExplicita paginaAtual={paginaAtual} totalItens={totalItens} itensPorPagina={itensPorPagina} caminhoBase="/pedidos" parametros={{ status: statusAtivo }} rotulo={{ singular: 'pedido', plural: 'pedidos' }} />
        </>
      )}
    </div>
  );
}
