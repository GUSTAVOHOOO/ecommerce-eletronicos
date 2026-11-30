'use client';
// [UC-SIS-04] [RNF-DES-04] Hook de assinatura SSE filtrado por pedidoId.
import { useEffect, useRef } from 'react';
import { assinar, type EventoSseSaida } from '@/lib/sse-cliente';

export function useEventosPedido(pedidoId: string, aoReceberEvento: (evento: EventoSseSaida) => void): void {
  const callbackRef = useRef(aoReceberEvento);
  useEffect(() => { callbackRef.current = aoReceberEvento; }, [aoReceberEvento]);
  useEffect(() => {
    if (!pedidoId) return;
    return assinar((evento) => { if (evento.pedidoId === pedidoId) callbackRef.current(evento); });
  }, [pedidoId]);
}
