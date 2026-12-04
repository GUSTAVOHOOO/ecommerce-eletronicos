import Link from 'next/link';
import { AlertTriangle, PackageOpen, ShieldAlert } from 'lucide-react';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { AtualizadorFilaAoVivo } from '@/components/operacao/AtualizadorFilaAoVivo';
import { BotaoIniciarSeparacao } from '@/components/operacao/BotaoIniciarSeparacao';
import { BadgeStatusPedido } from '@/components/pedido/BadgeStatusPedido';
import type { PedidoOperacaoResumoSaida, StatusOperacao, Transportadora } from '@/lib/operacao';

export interface FilaOperacaoProps { pedidos: readonly PedidoOperacaoResumoSaida[]; statusAtivo?: StatusOperacao; atrasadoAtivo?: boolean; ocorrenciaAbertaAtiva?: boolean; paginaAtual: number; totalItens: number; itensPorPagina: number; }
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const FILTROS: ReadonlyArray<{ valor?: StatusOperacao; rotulo: string }> = [{ rotulo: 'Fila ativa' }, { valor: 'PAGO', rotulo: 'Pago' }, { valor: 'EM_SEPARACAO', rotulo: 'Em Separação' }, { valor: 'ENVIADO', rotulo: 'Enviado' }];
const TRANSP: Record<Transportadora, string> = { CORREIOS: 'Correios', JADLOG: 'Jadlog', LOGGI: 'Loggi', ENTREGA_PROPRIA: 'Entrega própria' };
const PILL_ON = 'tap inline-flex items-center justify-center rounded-full border border-primary bg-primary-soft px-3.5 text-xs font-semibold text-primary-text transition-colors duration-[120ms] ease-snappy';
const PILL_OFF = 'tap inline-flex items-center justify-center rounded-full border border-border-strong bg-card px-3.5 text-xs font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const BTN_SEC = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const hrefFila = ({ status, atrasado, ocorrenciaAberta }: { status?: StatusOperacao; atrasado?: boolean; ocorrenciaAberta?: boolean }) => {
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (atrasado) qs.set('atrasado', 'true');
  if (ocorrenciaAberta) qs.set('ocorrenciaAberta', 'true');
  const s = qs.toString();
  return s ? `/operacao/pedidos?${s}` : '/operacao/pedidos';
};

export function FilaOperacao({ pedidos, statusAtivo, atrasadoAtivo = false, ocorrenciaAbertaAtiva = false, paginaAtual, totalItens, itensPorPagina }: FilaOperacaoProps) {
  const temFiltro = Boolean(statusAtivo || atrasadoAtivo || ocorrenciaAbertaAtiva);
  const statusBase = statusAtivo === 'ENVIADO' ? undefined : statusAtivo;
  return (
    <div className="space-y-4">
      <section aria-label="Filtros da fila operacional" className="space-y-3 rounded-xl bg-card p-4 shadow-hairline">
        <p aria-live="polite" aria-atomic="true" className="num text-sm text-muted-foreground">Mostrando {pedidos.length} de {totalItens} {totalItens === 1 ? 'pedido' : 'pedidos'}</p>
        <nav aria-label="Filtrar fila por Status do Pedido" className="flex flex-wrap gap-2">
          {FILTROS.map((f) => {
            const ativo = f.valor ? statusAtivo === f.valor : !temFiltro;
            return <Link key={f.rotulo} href={hrefFila({ status: f.valor })} prefetch={false} aria-current={ativo ? 'page' : undefined} className={ativo ? PILL_ON : PILL_OFF}>{f.rotulo}</Link>;
          })}
          <Link href={hrefFila({ status: statusBase, atrasado: !atrasadoAtivo, ocorrenciaAberta: ocorrenciaAbertaAtiva })} prefetch={false} aria-current={atrasadoAtivo ? 'page' : undefined} className={atrasadoAtivo ? PILL_ON : PILL_OFF}>Atrasados</Link>
          <Link href={hrefFila({ status: statusBase, atrasado: atrasadoAtivo, ocorrenciaAberta: !ocorrenciaAbertaAtiva })} prefetch={false} aria-current={ocorrenciaAbertaAtiva ? 'page' : undefined} className={ocorrenciaAbertaAtiva ? PILL_ON : PILL_OFF}>Com ocorrência aberta</Link>
        </nav>
      </section>
      <AtualizadorFilaAoVivo />
      {pedidos.length === 0 ? (
        <section role="status" className="rounded-xl bg-card p-8 text-center shadow-hairline">
          <PackageOpen aria-hidden="true" className="mx-auto size-6 text-muted-foreground" strokeWidth={1.75} />
          <h2 className="mt-3 text-lg font-semibold text-foreground">{temFiltro ? 'Nenhum Pedido encontrado para este filtro' : 'Fila de separação vazia'}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{temFiltro ? 'Ajuste os filtros para visualizar outros Pedidos da operação.' : 'Não há Pedidos Pagos ou Em Separação no momento. Novos Pedidos Pagos entram automaticamente na fila.'}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {temFiltro ? <Link href="/operacao/pedidos" prefetch={false} className={BTN_SEC}>Mostrar fila ativa</Link> : <Link href="/operacao/pedidos?status=ENVIADO" prefetch={false} className={BTN_SEC}>Ver pedidos Enviados</Link>}
          </div>
        </section>
      ) : (
        <>
          <ul aria-label="Fila FIFO de Pedidos" className="space-y-3">
            {pedidos.map((p) => (
              <li key={p.id} className={`rounded-xl bg-card p-4 shadow-hairline sm:p-5 ${p.temOcorrenciaAberta ? 'border-l-4 border-l-destructive' : p.atrasado ? 'border-l-4 border-l-warning-strong' : ''}`}>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2"><span className="code text-base font-semibold text-foreground">#{p.numero}</span><BadgeStatusPedido status={p.status} />{p.atrasado && <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-strong bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning"><AlertTriangle aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Atrasado: mais de 2 dias úteis</span></span>}</div>
                    <p className="text-sm text-muted-foreground">Pago em {p.pagoEm ? <time dateTime={p.pagoEm} className="num">{DATA_BR.format(new Date(p.pagoEm))}</time> : '—'} · <span className="num">{p.totalItens}</span> {p.totalItens === 1 ? 'item' : 'itens'}{p.transportadora && p.codigoRastreio ? <> · {TRANSP[p.transportadora]} <span className="code">{p.codigoRastreio}</span></> : null}</p>
                    <ul aria-label={`Produtos do pedido #${p.numero}`} className="space-y-1 text-sm text-foreground">{p.itens.map((item, index) => <li key={`${item.nomeProduto}-${index}`}><span className="num font-semibold">{item.quantidade}{'\u00D7'}</span> {item.nomeProduto}</li>)}</ul>
                    <p className="text-sm text-muted-foreground">Destino: {p.cidade}/{p.uf} {'\u00B7'} CEP <span className="code">{`${p.cep.slice(0, 5)}-${p.cep.slice(5)}`}</span></p>
                    {p.temOcorrenciaAberta && <p className="inline-flex items-center gap-1.5 rounded-lg border border-destructive bg-destructive-soft px-3 py-1.5 text-xs font-semibold text-destructive"><ShieldAlert aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Ocorrência aberta — separação bloqueada</span></p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 sm:shrink-0 sm:border-t-0 sm:pt-0">
                    <BotaoIniciarSeparacao pedidoId={p.id} numeroPedido={p.numero} status={p.status} temOcorrenciaAberta={p.temOcorrenciaAberta} />
                    <Link href={`/operacao/pedidos/${p.id}`} prefetch={false} aria-label={`Ver pedido #${p.numero}`} className={BTN_SEC}>Ver pedido</Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <PaginacaoExplicita paginaAtual={paginaAtual} totalItens={totalItens} itensPorPagina={itensPorPagina} caminhoBase="/operacao/pedidos" parametros={{ status: statusAtivo, atrasado: atrasadoAtivo ? 'true' : undefined, ocorrenciaAberta: ocorrenciaAbertaAtiva ? 'true' : undefined }} rotulo={{ singular: 'pedido', plural: 'pedidos' }} />
        </>
      )}
    </div>
  );
}
