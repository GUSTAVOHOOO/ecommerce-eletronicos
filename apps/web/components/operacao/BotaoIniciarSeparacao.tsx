'use client';
// [UC-LOG-01] [RN-LOG-01] [FORM-08] Botão reutilizável para iniciar separação de Pedido Pago.
import type { components } from '@loja/contrato';
import { useRef, useState } from 'react';
import { iniciarSeparacao, type ResultadoIniciarSeparacao } from '@/app/(logistica)/operacao/pedidos/actions';
import { Button } from '@/components/ui/button';

export type StatusPedidoOperacao = components['schemas']['StatusPedido'];
export interface BotaoIniciarSeparacaoProps {
  pedidoId: string; numeroPedido: number; status: StatusPedidoOperacao; temOcorrenciaAberta: boolean;
  aoIniciar?: (pedidoId: string) => Promise<ResultadoIniciarSeparacao>;
}

/** Ação "Iniciar separação" exibida apenas para Pedido Pago sem Ocorrência aberta. */
export function BotaoIniciarSeparacao({ pedidoId, numeroPedido, status, temOcorrenciaAberta, aoIniciar = iniciarSeparacao }: BotaoIniciarSeparacaoProps) {
  const [pendente, setPendente] = useState(false);
  const [anuncio, setAnuncio] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const executandoRef = useRef(false);
  const podeIniciar = status === 'PAGO' && !temOcorrenciaAberta;
  if (!podeIniciar && !anuncio && !erro) return null;
  const acionar = async () => {
    if (executandoRef.current) return;
    executandoRef.current = true; setPendente(true); setErro(null);
    try {
      const res = await aoIniciar(pedidoId);
      if (!res.ok) { setAnuncio(null); setErro(res.erro); return; }
      setAnuncio(`Separação iniciada para o Pedido #${numeroPedido}.`);
    } catch { setAnuncio(null); setErro('Não foi possível iniciar a separação. Tente novamente.'); }
    finally { executandoRef.current = false; setPendente(false); }
  };
  return (
    <>
      {podeIniciar && <Button type="button" aria-busy={pendente} onClick={() => { void acionar(); }}>{pendente ? 'Iniciando...' : 'Iniciar separação'}</Button>}
      <div role="status" aria-live="polite" aria-atomic="true" className={anuncio ? 'basis-full rounded-lg border border-success bg-success-soft px-3 py-2 text-xs font-medium text-success' : 'sr-only'}>{anuncio ?? ''}</div>
      {erro && <p role="alert" aria-live="assertive" className="basis-full rounded-lg border border-destructive bg-destructive-soft px-3 py-2 text-xs font-medium text-destructive">{erro}</p>}
    </>
  );
}
