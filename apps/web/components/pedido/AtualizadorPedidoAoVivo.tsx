'use client';
// [ADR-0006] [RNF-DES-04] [RNF-INT-07] [RNF-CON-06] Atualização ao vivo da Linha do Tempo via SSE.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useEventosPedido } from '@/components/pagamento/useEventosPedido';
import type { StatusPedido } from '@/lib/pedidos';
import type { EventoSseSaida } from '@/lib/sse-cliente';

export interface AtualizadorPedidoAoVivoProps {
  readonly pedidoId: string;
}

const ROTULO_STATUS: Record<StatusPedido, string> = {
  AGUARDANDO_PAGAMENTO: 'Aguardando Pagamento',
  PAGO: 'Pago',
  EM_SEPARACAO: 'Em Separação',
  ENVIADO: 'Enviado',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
};

function textoAnuncio(evento: EventoSseSaida): string | null {
  if (evento.tipo === 'PEDIDO_STATUS_ALTERADO') {
    const rotulo = evento.statusNovo && Object.hasOwn(ROTULO_STATUS, evento.statusNovo)
      ? ROTULO_STATUS[evento.statusNovo]
      : null;
    return rotulo ? `Status do pedido atualizado: ${rotulo}.` : 'Status do pedido atualizado.';
  }
  if (evento.tipo === 'ESTORNO_CONCLUIDO') return 'Estorno do pedido concluído.';
  return null;
}

/** Ouve eventos SSE do pedido e recarrega o Server Component sem duplicar a Linha do Tempo. */
export function AtualizadorPedidoAoVivo({ pedidoId }: AtualizadorPedidoAoVivoProps) {
  const router = useRouter();
  const [anuncio, setAnuncio] = useState('');
  const jaAbriuRef = useRef(false);

  useEffect(() => { jaAbriuRef.current = false; }, [pedidoId]);

  useEventosPedido(
    pedidoId,
    (evento) => {
      const mensagem = textoAnuncio(evento);
      if (!mensagem) return;
      setAnuncio(mensagem);
      router.refresh();
    },
    () => {
      if (!jaAbriuRef.current) { jaAbriuRef.current = true; return; }
      router.refresh();
    },
  );

  return <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{anuncio}</div>;
}
