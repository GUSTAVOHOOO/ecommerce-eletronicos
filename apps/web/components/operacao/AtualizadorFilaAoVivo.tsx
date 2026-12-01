'use client';
// [ADR-0006] [UC-LOG-01] [RNF-DES-04] Atualização ao vivo da fila operacional via SSE singleton.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { assinar } from '@/lib/sse-cliente';

const STATUS_FILA = new Set(['PAGO', 'EM_SEPARACAO', 'ENVIADO', 'CANCELADO']);

/** Ouve o SSE da operação sem filtro de pedido, recarrega a fila e anuncia novos pedidos pagos. */
export function AtualizadorFilaAoVivo() {
  const router = useRouter();
  const [anuncio, setAnuncio] = useState('');
  const routerRef = useRef(router), jaAbriuRef = useRef(false);
  useEffect(() => { routerRef.current = router; }, [router]);
  useEffect(() => {
    jaAbriuRef.current = false;
    return assinar(
      (ev) => {
        if (ev.tipo !== 'PEDIDO_STATUS_ALTERADO' || !ev.statusNovo || !STATUS_FILA.has(ev.statusNovo)) return;
        if (ev.statusNovo === 'PAGO') setAnuncio(ev.numeroPedido != null ? `Novo pedido pago na fila: #${ev.numeroPedido}.` : 'Novo pedido pago na fila.');
        routerRef.current.refresh();
      },
      { aoAbrir: () => { if (!jaAbriuRef.current) { jaAbriuRef.current = true; return; } routerRef.current.refresh(); } },
    );
  }, []);
  return <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{anuncio}</div>;
}
