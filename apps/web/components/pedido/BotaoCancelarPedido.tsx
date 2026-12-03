'use client';
import { useRef, useState } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { cancelarMeuPedido, type ResultadoCancelarPedido } from '@/app/(cliente)/pedidos/[id]/actions';
import { Button } from '@/components/ui/button';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { StatusPedido } from '@/lib/pedidos';

export interface ItemResumoCancelamento { readonly nome: string; readonly quantidade: number; }
export interface BotaoCancelarPedidoProps {
  pedidoId: string; numeroPedido: number; status: StatusPedido; totalCentavos: number;
  itens?: readonly ItemResumoCancelamento[];
  aoCancelar?: (pedidoId: string) => Promise<ResultadoCancelarPedido>;
}

const STATUS_CANCELAVEIS = new Set<StatusPedido>(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO']);
const BTN_GATILHO = 'tap inline-flex items-center justify-center rounded-lg border border-destructive bg-card px-4 text-sm font-semibold text-destructive transition-colors duration-[120ms] ease-snappy hover:bg-destructive-soft';
const BACKDROP_CLS = 'fixed inset-0 z-50 bg-black/50 transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0';
const POPUP_CLS = 'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover p-6 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[200ms] ease-snappy data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0';

/** Cancelamento de Pedido pelo Cliente em até 2 cliques (UC-COM-06, RNF-INT-15). */
export function BotaoCancelarPedido({ pedidoId, numeroPedido, status, totalCentavos, itens, aoCancelar = cancelarMeuPedido }: BotaoCancelarPedidoProps) {
  const [aberto, setAberto] = useState(false);
  const [pendente, setPendente] = useState(false);
  const [anuncio, setAnuncio] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const executandoRef = useRef(false);
  const refGatilho = useRef<HTMLButtonElement>(null);
  const refSeguro = useRef<HTMLButtonElement>(null);
  const podeCancelar = STATUS_CANCELAVEIS.has(status), jaPago = status === 'PAGO' || status === 'EM_SEPARACAO';
  if (!podeCancelar && !anuncio && !erro) return null;

  const confirmar = async () => {
    if (executandoRef.current) return;
    executandoRef.current = true; setPendente(true); setErro(null);
    try {
      const res = await aoCancelar(pedidoId);
      setAberto(false);
      if (!res.ok) { setAnuncio(null); setErro(res.erro); return; }
      setAnuncio(jaPago
        ? `Pedido #${numeroPedido} cancelado. Estoque e cupom devolvidos e estorno solicitado.`
        : `Pedido #${numeroPedido} cancelado. Estoque e cupom devolvidos e nada será cobrado.`);
    } catch {
      setAberto(false); setAnuncio(null); setErro('Não foi possível cancelar o pedido. Tente novamente.');
    } finally {
      executandoRef.current = false; setPendente(false);
    }
  };

  return (
    <>
      {podeCancelar && (
        <AlertDialog.Root open={aberto} onOpenChange={(prox) => { if (!pendente) setAberto(prox); }}>
          <AlertDialog.Trigger ref={refGatilho} type="button" className={BTN_GATILHO}>Cancelar Pedido</AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Backdrop className={BACKDROP_CLS} />
            <AlertDialog.Popup data-motion="scale" initialFocus={refSeguro} finalFocus={refGatilho} className={POPUP_CLS}>
              <AlertDialog.Title className="text-lg font-semibold text-foreground">Cancelar o Pedido <span className="code">#{numeroPedido}</span>?</AlertDialog.Title>
              <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">Confira os efeitos imediatos do cancelamento antes de confirmar:</AlertDialog.Description>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-foreground">
                {itens && itens.length > 0 && <li>{itens.map((it) => `${it.nome} (${it.quantidade} unid.)`).join(', ')}.</li>}
                <li><strong>Devolução automática:</strong> o estoque reservado e o uso de cupom serão devolvidos.</li>
                {jaPago
                  ? <li><strong>Estorno automático:</strong> como este pedido já foi pago, o estorno de <strong className="num">{formatarCentavosBrl(totalCentavos)}</strong> será solicitado pelo mesmo meio de pagamento.</li>
                  : <li><strong>Sem cobrança:</strong> nada será cobrado e o pagamento pendente será cancelado.</li>}
              </ul>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <AlertDialog.Close ref={refSeguro} render={<Button type="button" variant="outline" />}>Manter Pedido</AlertDialog.Close>
                <Button type="button" variant="destructive" aria-busy={pendente} onClick={() => { void confirmar(); }}>{pendente ? 'Cancelando...' : 'Confirmar cancelamento'}</Button>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      )}
      <div role="status" aria-live="polite" aria-atomic="true" className={anuncio ? 'w-full rounded-lg border border-success bg-success-soft px-3 py-2 text-sm font-medium text-success' : 'sr-only'}>{anuncio ?? ''}</div>
      {erro && <p role="alert" aria-live="assertive" className="w-full rounded-lg border border-destructive bg-destructive-soft px-3 py-2 text-sm font-medium text-destructive">{erro}</p>}
    </>
  );
}
