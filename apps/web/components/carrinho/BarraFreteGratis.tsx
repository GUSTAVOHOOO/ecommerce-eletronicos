// [RN-FRT-04] [D-11] Barra de progresso acessível para Frete grátis (> R$ 299,00 = 29900 centavos).
import { CheckCircle2, Truck } from 'lucide-react';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { cn } from '@/lib/utils';

export const LIMITE_FRETE_GRATIS_CENTAVOS = 29900;
export interface BarraFreteGratisProps { subtotalComDescontoCentavos: number; faltaParaFreteGratisCentavos?: number }

export function BarraFreteGratis({ subtotalComDescontoCentavos, faltaParaFreteGratisCentavos }: BarraFreteGratisProps) {
  const gratis = faltaParaFreteGratisCentavos !== undefined ? faltaParaFreteGratisCentavos === 0 && subtotalComDescontoCentavos > 0 : subtotalComDescontoCentavos > LIMITE_FRETE_GRATIS_CENTAVOS;
  const faltam = gratis ? 0 : Math.max(1, faltaParaFreteGratisCentavos ?? LIMITE_FRETE_GRATIS_CENTAVOS + 1 - subtotalComDescontoCentavos);
  const pct = gratis ? 100 : Math.min(99, Math.max(0, Math.floor((subtotalComDescontoCentavos / LIMITE_FRETE_GRATIS_CENTAVOS) * 100)));
  const texto = gratis ? 'Você ganhou Frete grátis neste Pedido (subtotal acima de R$ 299,00).' : `Faltam ${formatarCentavosBrl(faltam)} para liberar Frete grátis (acima de R$ 299,00).`;
  const Icone = gratis ? CheckCircle2 : Truck;
  return (
    <section aria-label="Progresso para Frete grátis" className="rounded-xl bg-card p-4 shadow-hairline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={cn('flex items-center gap-2 text-sm font-semibold', gratis ? 'text-success' : 'text-primary-text')}><Icone aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>{texto}</span></p>
        <span className="num text-xs font-medium text-muted-foreground">Meta: {formatarCentavosBrl(LIMITE_FRETE_GRATIS_CENTAVOS)}</span>
      </div>
      <progress aria-label="Progresso para Frete grátis" aria-valuetext={texto} value={pct} max={100} className={cn('mt-2.5 block h-2.5 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:rounded-full [&::-moz-progress-bar]:rounded-full', gratis ? '[&::-webkit-progress-value]:bg-success [&::-moz-progress-bar]:bg-success' : '[&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary')} />
    </section>
  );
}
