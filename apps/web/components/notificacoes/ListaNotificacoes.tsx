'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { NotificacaoSaida } from '@/lib/notificacoes';
import { marcarNotificacaoLida, marcarTodasNotificacoesLidas, type ResultadoMarcarNotificacao, type ResultadoMarcarTodasNotificacoes } from '@/lib/notificacoes-actions';

export interface RotasNotificacao { pedido?: string; produto?: string; ocorrencia?: string }
export interface ListaNotificacoesProps {
  itens: readonly NotificacaoSaida[]; page: number; size: number; total: number; totalNaoLidas: number;
  caminhoBase: string; apenasNaoLidas?: boolean; rotas?: RotasNotificacao; linkVazio?: { href: string; rotulo: string };
  aoMarcarLida?: (notificacaoId: string, caminho?: string) => Promise<ResultadoMarcarNotificacao>;
  aoMarcarTodas?: (caminho?: string) => Promise<ResultadoMarcarTodasNotificacoes>;
}
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
const formatarData = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : DATA_BR.format(d); };
const F_ON = 'tap inline-flex items-center rounded-full border border-primary bg-primary-soft px-4 text-xs font-semibold text-primary-text';
const F_OFF = 'tap inline-flex items-center rounded-full border border-border-strong bg-card px-4 text-xs font-medium text-foreground hover:bg-muted';
const P_ON = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground hover:bg-muted';
const P_OFF = 'tap inline-flex items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-muted-foreground opacity-50';
const L_PRI = 'tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover';
const L_SEC = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-xs font-semibold text-foreground hover:bg-muted';
const montarHref = (base: string, pagina: number, filtro: boolean) => { const qs = new URLSearchParams(); if (filtro) qs.set('apenasNaoLidas', '1'); if (pagina > 1) qs.set('page', String(pagina)); return qs.size ? `${base}?${qs.toString()}` : base; };
const resolverDestino = (item: NotificacaoSaida, rotas?: RotasNotificacao) =>
  item.ocorrenciaId && rotas?.ocorrencia ? { href: `${rotas.ocorrencia}/${encodeURIComponent(item.ocorrenciaId)}`, rotulo: 'Abrir Ocorrência' }
    : item.produtoId && rotas?.produto ? { href: `${rotas.produto}/${encodeURIComponent(item.produtoId)}`, rotulo: 'Abrir Produto' }
    : item.pedidoId && rotas?.pedido ? { href: `${rotas.pedido}/${encodeURIComponent(item.pedidoId)}`, rotulo: 'Abrir Pedido' } : null;

export function ListaNotificacoes({ itens, page, size, total, totalNaoLidas, caminhoBase, apenasNaoLidas = false, rotas, linkVazio, aoMarcarLida = marcarNotificacaoLida, aoMarcarTodas = marcarTodasNotificacoesLidas }: ListaNotificacoesProps) {
  const [lidas, setLidas] = useState<ReadonlySet<string>>(() => new Set());
  const [todas, setTodas] = useState(false);
  const [ui, setUi] = useState<{ pendente?: string; aviso?: string; erro?: string }>({});
  const naoLidas = todas ? 0 : Math.max(0, totalNaoLidas - itens.filter((i) => !i.lidaEm && lidas.has(i.id)).length);
  const totalPaginas = Math.max(1, Math.ceil(total / Math.max(1, size)));

  const tratarMarcarLida = async (item: NotificacaoSaida) => {
    setUi({ pendente: item.id });
    const res = await aoMarcarLida(item.id, caminhoBase);
    if (!res.ok) return setUi({ erro: res.erro });
    setLidas((atual) => new Set(atual).add(item.id));
    setUi({ aviso: `Notificação "${item.titulo}" marcada como lida.` });
  };
  const tratarMarcarTodas = async () => {
    setUi({ pendente: 'todas' });
    const res = await aoMarcarTodas(caminhoBase);
    if (!res.ok) return setUi({ erro: res.erro });
    setTodas(true);
    setUi({ aviso: 'Todas as notificações foram marcadas como lidas.' });
  };
  return (
    <div className="space-y-5">
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{ui.aviso ?? ''}</div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">Central de Notificações</h1><p className="num mt-1 text-sm text-muted-foreground">{naoLidas} {naoLidas === 1 ? 'não lida' : 'não lidas'} de {total} {total === 1 ? 'notificação' : 'notificações'}</p></div>
        <Button type="button" variant="outline" disabled={naoLidas === 0 || ui.pendente === 'todas'} onClick={tratarMarcarTodas}>{ui.pendente === 'todas' ? 'Marcando...' : 'Marcar todas como lidas'}</Button>
      </div>
      <nav aria-label="Filtrar notificações" className="flex flex-wrap gap-2"><Link href={caminhoBase} aria-current={!apenasNaoLidas ? 'page' : undefined} className={!apenasNaoLidas ? F_ON : F_OFF}>Todas</Link><Link href={`${caminhoBase}?apenasNaoLidas=1`} aria-current={apenasNaoLidas ? 'page' : undefined} className={`num ${apenasNaoLidas ? F_ON : F_OFF}`}>Não lidas ({naoLidas})</Link></nav>
      {ui.erro && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">{ui.erro}</p>}
      {itens.length === 0 ? (
        <section className="rounded-xl bg-card p-8 text-center shadow-hairline">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-muted text-muted-foreground"><Bell aria-hidden="true" className="size-6" strokeWidth={1.75} /></div>
          <h2 className="mt-4 text-lg font-semibold">{apenasNaoLidas ? 'Nenhuma notificação não lida' : 'Você ainda não tem notificações'}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{apenasNaoLidas ? 'Todas as suas notificações já foram lidas.' : 'Quando houver novidades importantes para sua conta, elas aparecerão aqui.'}</p>
          {apenasNaoLidas ? <Link href={caminhoBase} className={`mt-5 ${L_SEC}`}>Ver todas as notificações</Link> : linkVazio && <Link href={linkVazio.href} className={`mt-5 ${L_PRI}`}>{linkVazio.rotulo}</Link>}
        </section>
      ) : (
        <ul aria-label="Lista de notificações" className="space-y-3">
          {itens.map((item) => {
            const lida = Boolean(item.lidaEm) || todas || lidas.has(item.id), destino = resolverDestino(item, rotas);
            return (
              <li key={item.id} data-lida={lida ? 'true' : 'false'} className={`flex flex-col gap-3 rounded-xl bg-card p-4 shadow-hairline sm:flex-row sm:items-start sm:justify-between${lida ? '' : ' border-l-4 border-primary'}`}>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">{lida ? <Badge variant="secondary">Lida</Badge> : <Badge variant="default"><span aria-hidden="true" className="size-2 rounded-full bg-primary" />Não lida</Badge>}<time dateTime={item.criadoEm} className="num text-xs text-muted-foreground">{formatarData(item.criadoEm)}</time></div>
                  <h2 className={`text-base text-foreground ${lida ? 'font-medium' : 'font-semibold'}`}>{item.titulo}</h2>
                  <p className="text-sm text-muted-foreground">{item.texto}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">{!lida && <Button type="button" variant="outline" size="sm" disabled={ui.pendente === item.id || ui.pendente === 'todas'} aria-label={`Marcar como lida: ${item.titulo}`} onClick={() => tratarMarcarLida(item)}>Marcar como lida</Button>}{destino && <Link href={destino.href} onClick={() => { if (!lida) void tratarMarcarLida(item); }} className={lida ? L_SEC : L_PRI}>{destino.rotulo}</Link>}</div>
              </li>
            );
          })}
        </ul>
      )}
      {totalPaginas > 1 && <nav aria-label="Paginação de notificações" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 shadow-hairline"><p className="num text-sm text-muted-foreground">Página {page} de {totalPaginas}</p><div className="flex items-center gap-2">{page > 1 ? <Link href={montarHref(caminhoBase, page - 1, apenasNaoLidas)} className={P_ON}>Anterior</Link> : <button type="button" disabled className={P_OFF}>Anterior</button>}{page < totalPaginas ? <Link href={montarHref(caminhoBase, page + 1, apenasNaoLidas)} className={P_ON}>Próxima</Link> : <button type="button" disabled className={P_OFF}>Próxima</button>}</div></nav>}
    </div>
  );
}
