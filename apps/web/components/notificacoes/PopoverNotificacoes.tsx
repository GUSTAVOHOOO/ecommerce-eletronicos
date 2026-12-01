'use client';
// [UC-COM-08] [RNF-INT-07] Popover das últimas notificações carregado sob demanda.
import Link from 'next/link';
import type { NotificacaoSaida } from '@/lib/notificacoes';

export interface PopoverNotificacoesProps {
  readonly id: string; readonly itens: readonly NotificacaoSaida[]; readonly caminhoNotificacoes: string;
  readonly rotaPedido?: string; readonly aoFechar: (devolverFoco?: boolean) => void;
}
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const formatarData = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : DATA_BR.format(d); };

export function PopoverNotificacoes({ id, itens, caminhoNotificacoes, rotaPedido, aoFechar }: PopoverNotificacoesProps) {
  const ultimas = itens.slice(0, 5);
  return (
    <div id={id} role="dialog" aria-label="Notificações recentes" className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-popover">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
        <h2 className="text-sm font-semibold text-foreground">Notificações recentes</h2>
        <button type="button" onClick={() => aoFechar(true)} className="tap inline-flex items-center justify-center rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">Fechar</button>
      </div>
      {ultimas.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma notificação recente.</p> : (
        <ul aria-label="Últimas notificações" className="mt-2 max-h-80 space-y-2 overflow-y-auto">
          {ultimas.map((item) => {
            const lida = Boolean(item.lidaEm), href = item.pedidoId && rotaPedido ? `${rotaPedido}/${encodeURIComponent(item.pedidoId)}` : null;
            return (
              <li key={item.id} data-lida={lida ? 'true' : 'false'} className={`rounded-lg bg-card p-2.5 shadow-hairline${lida ? '' : ' border-l-4 border-primary'}`}>
                <div className="flex items-center justify-between gap-2 text-xs"><span className={lida ? 'font-medium text-muted-foreground' : 'font-semibold text-primary-text'}>{lida ? 'Lida' : 'Não lida'}</span><time dateTime={item.criadoEm} className="num text-muted-foreground">{formatarData(item.criadoEm)}</time></div>
                <p className={`mt-1 text-sm text-foreground ${lida ? 'font-medium' : 'font-semibold'}`}>{item.titulo}</p>
                <p className="line-clamp-2 text-xs text-muted-foreground">{item.texto}</p>
                {href && <Link href={href} prefetch={false} onClick={() => aoFechar(false)} className="tap mt-1 inline-flex items-center text-xs font-semibold text-primary-text hover:underline">Abrir Pedido</Link>}
              </li>
            );
          })}
        </ul>
      )}
      <Link href={caminhoNotificacoes} prefetch={false} onClick={() => aoFechar(false)} className="tap mt-2 flex w-full items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-sm font-semibold text-foreground hover:bg-muted">Ver todas</Link>
    </div>
  );
}
