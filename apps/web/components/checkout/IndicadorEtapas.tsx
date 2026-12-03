'use client';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ETAPAS_CHECKOUT, normalizarEtapaCheckout, type EtapaCheckout } from './etapas';

export function BarraEtapas({ etapaAtual }: { etapaAtual: EtapaCheckout }) {
  const atual = ETAPAS_CHECKOUT.find((e) => e.id === etapaAtual) ?? ETAPAS_CHECKOUT[0];
  return (
    <div className="rounded-xl bg-card p-4 shadow-hairline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success"><Lock aria-hidden="true" className="size-3.5" />Checkout seguro</span><p className="num text-sm font-semibold text-primary-text">Etapa {atual.numero} de 4 — {atual.rotulo}</p></div>
        <Link href="/carrinho" className="tap inline-flex items-center rounded-lg border border-border-strong bg-card px-3 text-xs font-medium hover:bg-muted sm:text-sm">Voltar ao Carrinho</Link>
      </div>
      <nav aria-label="Etapas do checkout" className="mt-3">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">{ETAPAS_CHECKOUT.map((etapa) => { const ativa = etapa.id === etapaAtual; return <li key={etapa.id} aria-current={ativa ? 'step' : undefined} className={`flex min-h-12 items-center gap-2 rounded-lg border px-3 text-xs ${ativa ? 'border-primary bg-primary-soft font-semibold text-primary-text' : 'border-border-strong bg-card font-medium text-muted-foreground'}`}><span className={`num grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${ativa ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'}`}>{etapa.numero}</span><span>{etapa.rotulo}</span></li>; })}</ol>
      </nav>
    </div>
  );
}
export function IndicadorEtapas() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const etapaUrl = normalizarEtapaCheckout(searchParams.get('etapa'));
  const [override, setOverride] = useState<{ base: EtapaCheckout; etapa: EtapaCheckout } | null>(null);
  useEffect(() => {
    const ouvir = (ev: Event) => setOverride({ base: etapaUrl, etapa: normalizarEtapaCheckout((ev as CustomEvent<string>).detail) });
    window.addEventListener('checkout:etapa', ouvir);
    return () => window.removeEventListener('checkout:etapa', ouvir);
  }, [etapaUrl]);
  return pathname && pathname !== '/checkout' ? null : <BarraEtapas etapaAtual={override?.base === etapaUrl ? override.etapa : etapaUrl} />;
}
