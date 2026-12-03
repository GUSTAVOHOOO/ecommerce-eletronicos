import { Suspense } from 'react';
import { BarraEtapas, IndicadorEtapas } from '@/components/checkout/IndicadorEtapas';
export default function LayoutCheckout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="mx-auto max-w-5xl space-y-5"><Suspense fallback={<BarraEtapas etapaAtual="identificacao" />}><IndicadorEtapas /></Suspense>{children}</div>;
}
