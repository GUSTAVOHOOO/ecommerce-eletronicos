'use client';
// [UC-COM-08] [ADR-0006] [RNF-DES-04] [RNF-INT-07] Ilha SSE do sino com popover carregado sob demanda.
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { NotificacaoSaida } from '@/lib/notificacoes';
import { assinar, type EventoSseSaida } from '@/lib/sse-cliente';

const PopoverNotificacoes = lazy(() => import('./PopoverNotificacoes').then((m) => ({ default: m.PopoverNotificacoes })));
const TIPO_NOTIF: Record<EventoSseSaida['tipo'], NotificacaoSaida['tipo']> = {
  PEDIDO_STATUS_ALTERADO: 'STATUS_PEDIDO', PAGAMENTO_RECUSADO: 'PAGAMENTO_RECUSADO', ESTORNO_CONCLUIDO: 'ESTORNO_CONCLUIDO',
  ESTOQUE_MINIMO_ATINGIDO: 'ESTOQUE_MINIMO', OCORRENCIA_ABERTA: 'OCORRENCIA_ABERTA',
};
const ITENS_VAZIOS: readonly NotificacaoSaida[] = [];
const POPOVER_CLS = 'absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-4 text-sm text-muted-foreground shadow-popover';

export interface SinoAoVivoProps {
  readonly totalInicial: number | null; readonly itensIniciais?: readonly NotificacaoSaida[];
  readonly caminhoNotificacoes?: string; readonly rotaPedido?: string; readonly icone?: ReactNode;
}

export function SinoAoVivo({ totalInicial, itensIniciais = ITENS_VAZIOS, caminhoNotificacoes = '/notificacoes', rotaPedido, icone }: SinoAoVivoProps) {
  const router = useRouter();
  const [delta, setDelta] = useState<{ base: readonly NotificacaoSaida[]; recebidas: readonly NotificacaoSaida[] }>({ base: itensIniciais, recebidas: ITENS_VAZIOS });
  const [aberto, setAberto] = useState(false);
  const routerRef = useRef(router), itensRef = useRef(itensIniciais), botaoRef = useRef<HTMLButtonElement>(null), boxRef = useRef<HTMLDivElement>(null);
  const jaAbriuRef = useRef(false), vistosRef = useRef<Set<string>>(new Set());
  const popoverId = useId();
  const recebidas = delta.base === itensIniciais ? delta.recebidas : ITENS_VAZIOS;
  const total = totalInicial === null ? (recebidas.length > 0 ? recebidas.length : null) : totalInicial + recebidas.length;
  const itens = recebidas.length > 0 ? [...recebidas, ...itensIniciais.filter((i) => !recebidas.some((r) => r.id === i.id))].slice(0, 5) : itensIniciais;

  useEffect(() => { routerRef.current = router; }, [router]);
  useEffect(() => { itensRef.current = itensIniciais; }, [itensIniciais]);
  useEffect(() => {
    jaAbriuRef.current = false;
    return assinar(
      (ev) => {
        const chaveNotif = ev.notificacaoId ? `n:${ev.notificacaoId}` : null, chaveSeq = `s:${ev.sequencia}`;
        const jaNaBase = Boolean(ev.notificacaoId && itensRef.current.some((i) => i.id === ev.notificacaoId));
        if (jaNaBase || (chaveNotif && vistosRef.current.has(chaveNotif)) || vistosRef.current.has(chaveSeq)) return;
        if (chaveNotif) vistosRef.current.add(chaveNotif);
        vistosRef.current.add(chaveSeq);
        const nova: NotificacaoSaida = {
          id: ev.notificacaoId ?? `sse-${ev.sequencia}`, tipo: TIPO_NOTIF[ev.tipo], titulo: ev.titulo, texto: ev.texto,
          pedidoId: ev.pedidoId ?? null, produtoId: ev.produtoId ?? null, ocorrenciaId: ev.ocorrenciaId ?? null, lidaEm: null, criadoEm: ev.criadoEm,
        };
        setDelta((a) => ({ base: itensRef.current, recebidas: [nova, ...(a.base === itensRef.current ? a.recebidas : ITENS_VAZIOS)] }));
      },
      { aoAbrir: () => { if (!jaAbriuRef.current) { jaAbriuRef.current = true; return; } routerRef.current.refresh(); } },
    );
  }, []);

  const fechar = (devolverFoco = false) => { setAberto(false); if (devolverFoco) botaoRef.current?.focus(); };
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); fechar(true); } };
    const aoClicarFora = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener('keydown', aoTeclar);
    document.addEventListener('mousedown', aoClicarFora);
    return () => { document.removeEventListener('keydown', aoTeclar); document.removeEventListener('mousedown', aoClicarFora); };
  }, [aberto]);

  const rotulo = total === null ? 'Notificações' : total === 1 ? 'Notificações, 1 não lida' : `Notificações, ${total} não lidas`;
  return (
    <div ref={boxRef} className="relative">
      <button ref={botaoRef} type="button" aria-label={rotulo} aria-expanded={aberto} aria-haspopup="dialog" aria-controls={aberto ? popoverId : undefined} onClick={() => setAberto((v) => !v)} className="tap relative inline-flex items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">
        {icone}
        {total !== null && <span data-contador-notificacoes aria-live="polite" aria-atomic="true" className={`num inline-flex min-w-[1.5rem] items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${total > 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{total}</span>}
      </button>
      {aberto && <Suspense fallback={<div role="status" aria-busy="true" className={POPOVER_CLS}>Carregando notificações...</div>}><PopoverNotificacoes id={popoverId} itens={itens} caminhoNotificacoes={caminhoNotificacoes} rotaPedido={rotaPedido} aoFechar={fechar} /></Suspense>}
    </div>
  );
}
