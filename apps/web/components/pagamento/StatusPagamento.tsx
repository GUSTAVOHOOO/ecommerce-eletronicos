'use client';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PainelBoleto } from '@/components/pagamento/PainelBoleto';
import { PainelCartao } from '@/components/pagamento/PainelCartao';
import { PainelPix } from '@/components/pagamento/PainelPix';
import { useEventosPedido } from '@/components/pagamento/useEventosPedido';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { FormaPagamento, PagamentoSaida, StatusPedido } from '@/lib/pedidos';

export interface StatusPagamentoProps { pedidoId: string; numeroPedido: number; statusInicial: StatusPedido; formaPagamento: FormaPagamento; totalCentavos: number; pagamentoAtual: PagamentoSaida | null; agoraServidor: string }
const BADGE: Record<StatusPedido, [string, string, string]> = {
  AGUARDANDO_PAGAMENTO: ['Aguardando Pagamento', 'bg-warning-soft text-warning', 'bg-warning-strong'],
  PAGO: ['Pago', 'bg-success-soft text-success', 'bg-success'], EM_SEPARACAO: ['Em Separação', 'bg-primary-soft text-primary-text', 'bg-primary'],
  ENVIADO: ['Enviado', 'bg-muted text-foreground', 'bg-border-strong'], ENTREGUE: ['Entregue', 'bg-success-soft text-success', 'bg-success'],
  CANCELADO: ['Cancelado', 'bg-destructive-soft text-destructive', 'bg-destructive'],
};
const PAGOS = new Set<StatusPedido>(['PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE']);
const anuncioStatus = (s: StatusPedido) => (s === 'PAGO' ? 'Pagamento aprovado' : s === 'CANCELADO' ? 'Prazo esgotado' : `Status do Pedido: ${BADGE[s][0]}`);
export function StatusPagamento({ pedidoId, numeroPedido, statusInicial, formaPagamento, totalCentavos, pagamentoAtual, agoraServidor }: StatusPagamentoProps) {
  const router = useRouter();
  const [status, setStatus] = useState<StatusPedido>(statusInicial);
  const [statusServidor, setStatusServidor] = useState<StatusPedido>(statusInicial);
  const [anuncio, setAnuncio] = useState('');
  if (statusInicial !== statusServidor) {
    setStatusServidor(statusInicial);
    if (statusInicial !== status) { setStatus(statusInicial); setAnuncio(anuncioStatus(statusInicial)); }
  }
  useEventosPedido(
    pedidoId,
    (evento) => {
      if (evento.tipo !== 'PEDIDO_STATUS_ALTERADO' || !evento.statusNovo || !(evento.statusNovo in BADGE)) return;
      setStatus(evento.statusNovo);
      setAnuncio(anuncioStatus(evento.statusNovo));
    },
    () => { if (status === 'AGUARDANDO_PAGAMENTO') router.refresh(); },
  );
  const [rotulo, classe, ponto] = BADGE[status];
  return (
    <div className="space-y-4">
      <div aria-live="polite" aria-atomic="true" className="sr-only">{anuncio}</div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-card p-4 shadow-hairline"><span className="text-sm font-medium text-muted-foreground">Status do Pedido</span><span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${classe}`}><span aria-hidden="true" className={`size-2 rounded-full ${ponto}`} />{rotulo}</span></div>
      {PAGOS.has(status) ? (
        <section aria-labelledby="titulo-pago" className="rounded-xl border border-success bg-card p-5 shadow-hairline"><span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success"><CheckCircle2 aria-hidden="true" className="size-4" />Pagamento aprovado</span><h2 id="titulo-pago" className="mt-3 text-lg font-semibold">Tudo certo! Seu Pedido está Pago</h2><p className="mt-2 text-sm text-muted-foreground">Pagamento confirmado no valor de <strong className="num text-foreground">{formatarCentavosBrl(totalCentavos)}</strong>.</p><div className="mt-4 flex flex-wrap gap-2"><Link href={`/pedidos/${pedidoId}/comprovante`} className="tap inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Ver comprovante</Link><Link href="/pedidos" className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium hover:bg-muted">Meus Pedidos</Link></div></section>
      ) : formaPagamento === 'PIX' || pagamentoAtual?.forma === 'PIX' ? (
        <PainelPix numeroPedido={numeroPedido} valorCentavos={totalCentavos} pagamento={pagamentoAtual} agoraServidor={agoraServidor} expirado={status === 'CANCELADO'} onExpirar={() => { setStatus('CANCELADO'); setAnuncio('Prazo de pagamento do PIX esgotado.'); }} />
      ) : formaPagamento === 'BOLETO' ? (
        <PainelBoleto pedidoId={pedidoId} valorCentavos={totalCentavos} pagamento={pagamentoAtual} expirado={status === 'CANCELADO'} />
      ) : (
        <PainelCartao pedidoId={pedidoId} numeroPedido={numeroPedido} valorCentavos={totalCentavos} pagamentoInicial={pagamentoAtual} agoraServidor={agoraServidor} expirado={status === 'CANCELADO'} onAprovado={() => { setStatus('PAGO'); setAnuncio('Pagamento aprovado.'); }} onExpirar={() => { setStatus('CANCELADO'); setAnuncio('Prazo de pagamento esgotado.'); }} />
      )}
    </div>
  );
}
