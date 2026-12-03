'use client';
import Link from 'next/link';
import { useState } from 'react';
import { BotaoCopiar } from '@/components/pagamento/BotaoCopiar';
import { CronometroPix } from '@/components/pagamento/CronometroPix';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { PagamentoSaida } from '@/lib/pedidos';

function gerarCaminhoQr(codigo: string): string {
  let seed = 2166136261, path = 'M1 1h7v7H1zM2 2v5h5V2zM3 3h3v3H3zM21 1h7v7h-7zM22 2v5h5V2zM23 3h3v3h-3zM1 21h7v7H1zM2 22v5h5v-5zM3 23h3v3H3z';
  for (let i = 0; i < codigo.length; i += 1) seed = Math.imul(seed ^ codigo.charCodeAt(i), 16777619) >>> 0;
  for (let y = 1; y < 28; y += 2) for (let x = 1; x < 28; x += 2) {
    if ((x < 9 && y < 9) || (x > 19 && y < 9) || (x < 9 && y > 19)) continue;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    if ((seed & 1) === 1) path += `M${x} ${y}h2v2h-2z`;
  }
  return path;
}

export function PainelPix({ numeroPedido, valorCentavos, pagamento, agoraServidor, expirado, onExpirar }: { numeroPedido: number; valorCentavos: number; pagamento: PagamentoSaida | null; agoraServidor: string; expirado?: boolean; onExpirar?: () => void }) {
  const [expirouLocal, setExpirouLocal] = useState(() => Boolean(expirado) || pagamento?.status === 'EXPIRADO' || (pagamento?.expiraEm ? Date.parse(pagamento.expiraEm) <= Date.parse(agoraServidor) : false));
  if (expirado || expirouLocal) return (
    <section aria-labelledby="titulo-pix-expirado" className="rounded-xl border border-destructive bg-card p-5 shadow-hairline">
      <span className="inline-flex rounded-full bg-destructive-soft px-3 py-1 text-xs font-semibold text-destructive">Prazo de Pagamento esgotado</span>
      <h2 id="titulo-pix-expirado" className="mt-3 text-lg font-semibold">Prazo esgotado</h2>
      <p className="mt-2 text-sm text-muted-foreground">O prazo de 30 minutos para pagar com PIX venceu. O QR Code foi desativado e a reserva de estoque foi devolvida.</p>
      <div className="mt-4"><Link href="/carrinho" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Refazer Pedido</Link></div>
    </section>
  );
  if (!pagamento?.pixCopiaECola) return <section className="rounded-xl bg-card p-5 shadow-hairline"><h2 className="text-lg font-semibold">Pague com PIX</h2><p className="mt-2 text-sm text-muted-foreground">Código PIX indisponível no momento. Recarregue a página ou consulte Meus Pedidos.</p></section>;
  return (
    <section aria-labelledby="titulo-pix" className="space-y-4 rounded-xl bg-card p-5 shadow-hairline">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="titulo-pix" className="text-lg font-semibold">Pague com PIX</h2><CronometroPix expiraEm={pagamento.expiraEm ?? agoraServidor} agoraServidor={agoraServidor} onExpirar={() => { setExpirouLocal(true); onExpirar?.(); }} /></div>
      <p className="text-sm text-muted-foreground">Valor à vista: <strong className="num text-foreground">{formatarCentavosBrl(valorCentavos)}</strong>. Pague via Pix Copia e Cola ou escaneie o QR Code.</p>
      <div className="space-y-2"><label htmlFor="pix-copia-e-cola" className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pix Copia e Cola</label><input id="pix-copia-e-cola" type="text" readOnly value={pagamento.pixCopiaECola} className="code tap w-full rounded-lg border border-input bg-card px-3 text-base text-foreground sm:text-sm" /><BotaoCopiar texto={pagamento.pixCopiaECola} rotulo="Copiar código PIX" /></div>
      <div className="flex flex-col items-center rounded-xl border border-border bg-muted/40 p-4"><div className="aspect-square w-48 rounded-xl border border-border bg-white p-3 shadow-hairline"><svg role="img" aria-label={`QR Code PIX do Pedido #${numeroPedido}`} viewBox="0 0 29 29" className="size-full text-black" shapeRendering="crispEdges"><rect width="29" height="29" fill="#ffffff" /><path fill="currentColor" d={gerarCaminhoQr(pagamento.pixCopiaECola)} /></svg></div></div>
    </section>
  );
}
