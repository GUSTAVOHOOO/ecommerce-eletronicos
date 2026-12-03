'use client';
// [UC-SIS-04] [RNF-DES-04] Hook de assinatura SSE filtrado por pedidoId.
import { useEffect, useRef } from 'react';
import { assinar, type EventoSseSaida } from '@/lib/sse-cliente';

export function useEventosPedido(pedidoId: string, aoReceberEvento: (evento: EventoSseSaida) => void, aoAbrir?: () => void): void {
  const refs = useRef({ aoReceberEvento, aoAbrir });
  useEffect(() => { refs.current = { aoReceberEvento, aoAbrir }; }, [aoReceberEvento, aoAbrir]);
  useEffect(() => {
    if (!pedidoId) return;
    return assinar((ev) => { if (ev.pedidoId === pedidoId) refs.current.aoReceberEvento(ev); }, { aoAbrir: () => refs.current.aoAbrir?.() });
  }, [pedidoId]);
}
