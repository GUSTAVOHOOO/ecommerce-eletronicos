'use client';
// [UC-LOG-04] [RN-LOG-05] [RN-PED-08] Confirmação manual de entrega com diálogo de status final e aria-live.
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useRef, useState } from 'react';
import { confirmarEntrega, type ResultadoConfirmarEntrega } from '@/app/(logistica)/operacao/pedidos/actions';
import type { StatusPedidoOperacao } from '@/components/operacao/BotaoIniciarSeparacao';
import { Button } from '@/components/ui/button';

export interface BotaoConfirmarEntregaProps { pedidoId: string; numeroPedido: number; status: StatusPedidoOperacao; aoConfirmar?: (pedidoId: string) => Promise<ResultadoConfirmarEntrega>; }
const BACKDROP = 'fixed inset-0 z-50 bg-black/50 transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0', POPUP = 'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover p-6 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[200ms] ease-snappy data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0';
export function BotaoConfirmarEntrega({ pedidoId, numeroPedido, status, aoConfirmar = confirmarEntrega }: BotaoConfirmarEntregaProps) {
  const [aberto, setAberto] = useState(false), [pendente, setPendente] = useState(false), [anuncio, setAnuncio] = useState<string | null>(null), [erro, setErro] = useState<string | null>(null);
  const executandoRef = useRef(false), refGatilho = useRef<HTMLButtonElement>(null), refSeguro = useRef<HTMLButtonElement>(null);
  const podeConfirmar = status === 'ENVIADO', entregue = status === 'ENTREGUE';
  if (!podeConfirmar && !entregue && !anuncio && !erro) return null;
  const confirmar = async () => {
    if (executandoRef.current) return;
    executandoRef.current = true; setPendente(true); setErro(null);
    try {
      const res = await aoConfirmar(pedidoId); setAberto(false);
      if (!res.ok) { setAnuncio(null); setErro(res.erro); return; }
      setAnuncio(`Entrega confirmada para o Pedido #${numeroPedido}. Status final: Entregue.`);
    } catch { setAberto(false); setAnuncio(null); setErro('Não foi possível confirmar a entrega. Tente novamente.'); }
    finally { executandoRef.current = false; setPendente(false); }
  };
  return (
    <>
      {entregue && <span className="inline-flex min-h-12 items-center rounded-lg border border-success bg-success-soft px-3 text-xs font-semibold text-success">Entrega confirmada (status final)</span>}
      {podeConfirmar && (<AlertDialog.Root open={aberto} onOpenChange={(p) => { if (!pendente) setAberto(p); }}><AlertDialog.Trigger ref={refGatilho} render={<Button type="button" />}>Confirmar entrega</AlertDialog.Trigger><AlertDialog.Portal><AlertDialog.Backdrop className={BACKDROP} /><AlertDialog.Popup data-motion="scale" initialFocus={refSeguro} finalFocus={refGatilho} className={POPUP}><AlertDialog.Title className="text-lg font-semibold text-foreground">Confirmar entrega do Pedido <span className="code">#{numeroPedido}</span>?</AlertDialog.Title><AlertDialog.Description className="mt-2 text-sm text-muted-foreground">Entregue é um status final e não pode ser revertido. Confirme apenas após verificar a entrega com a transportadora.</AlertDialog.Description><div className="mt-5 flex flex-wrap justify-end gap-2"><AlertDialog.Close ref={refSeguro} render={<Button type="button" variant="outline" />}>Voltar</AlertDialog.Close><Button type="button" aria-busy={pendente} onClick={() => { void confirmar(); }}>{pendente ? 'Confirmando...' : 'Sim, confirmar entrega'}</Button></div></AlertDialog.Popup></AlertDialog.Portal></AlertDialog.Root>)}
      <div role="status" aria-live="polite" aria-atomic="true" className={anuncio ? 'basis-full rounded-lg border border-success bg-success-soft px-3 py-2 text-xs font-medium text-success' : 'sr-only'}>{anuncio ?? ''}</div>
      {erro && <p role="alert" aria-live="assertive" className="basis-full rounded-lg border border-destructive bg-destructive-soft px-3 py-2 text-xs font-medium text-destructive">{erro}</p>}
    </>
  );
}
