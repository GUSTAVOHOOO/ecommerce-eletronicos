// [UC-CAR-01] [RN-PRC-03..13] [RN-FRT-03] [D-06] [D-11] Formulários GET de simulação de Cupom e Frete por CEP.
import Link from 'next/link';
import { Tag, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { CarrinhoSaida } from '@/lib/schemas/carrinho';

const formatarCep = (cep: string) => cep.replace(/^(\d{5})(\d{3})$/, '$1-$2');
const formatarPeso = (g: number) => (g >= 1000 ? `${(g / 1000).toFixed(2).replace('.', ',')} kg` : `${g} g`);

export interface CupomFreteCarrinhoProps {
  carrinho: CarrinhoSaida; cupomDigitado?: string; cepDigitado?: string; erroCupom?: string; erroCep?: string;
}

export function CupomFreteCarrinho({ carrinho, cupomDigitado, cepDigitado, erroCupom, erroCep }: Readonly<CupomFreteCarrinhoProps>) {
  const frete = carrinho.freteSimulado;
  const cepLimpo = cepDigitado?.replace(/\D/g, '') ?? '';
  const cepAtivo = frete?.cep ?? (/^[0-9]{8}$/.test(cepLimpo) ? cepLimpo : undefined);
  const cepValor = cepAtivo ? formatarCep(cepAtivo) : (cepDigitado ?? '');
  const cupomValor = cupomDigitado ?? carrinho.cupomAplicado ?? '';
  const hrefRemover = cepAtivo ? `/carrinho?cep=${encodeURIComponent(cepAtivo)}` : '/carrinho';
  return (
    <div className="space-y-4">
      <section aria-label="Cupom de desconto" className="rounded-xl bg-card p-4 shadow-hairline">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground"><Tag aria-hidden="true" className="size-4 text-primary-text" strokeWidth={1.75} /><span>Cupom</span></h2>
        <p className="mt-1 text-xs text-muted-foreground">Aceita no máximo 1 Cupom por Pedido. Nunca incide sobre o Frete.</p>
        <form action="/carrinho" method="get" noValidate className="mt-3">
          {cepAtivo && <input type="hidden" name="cep" value={cepAtivo} />}
          <label htmlFor="cupom-codigo" className="block text-sm font-medium text-foreground">Código do Cupom</label>
          <div className="mt-1.5 flex items-center gap-2">
            <Input id="cupom-codigo" key={`cupom-${cupomValor}`} name="cupomCodigo" type="text" maxLength={50} defaultValue={cupomValor} placeholder="Ex.: VOLT10" autoCapitalize="characters" aria-invalid={!!erroCupom} aria-describedby={erroCupom ? 'cupom-erro' : undefined} className="code flex-1 uppercase" />
            <Button type="submit" variant="outline">Aplicar</Button>
          </div>
          {erroCupom && <p id="cupom-erro" role="alert" className="mt-2 text-xs font-medium text-destructive">{erroCupom}</p>}
        </form>
        {carrinho.cupomAplicado && (
          <div role="status" aria-live="polite" className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-success bg-success-soft p-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-success">Cupom <span className="code">{carrinho.cupomAplicado}</span> aplicado</p>
              <p className="text-xs text-foreground">Desconto de <span className="num font-medium">{formatarCentavosBrl(carrinho.descontoCupomCentavos)}</span> nos Produtos. Não incide sobre o Frete.</p>
            </div>
            <Link href={hrefRemover} className="tap inline-flex shrink-0 items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted">Remover</Link>
          </div>
        )}
      </section>
      <section aria-label="Calcular Frete" className="rounded-xl bg-card p-4 shadow-hairline">
        <h2 className="flex items-center gap-2 text-base font-semibold text-foreground"><Truck aria-hidden="true" className="size-4 text-primary-text" strokeWidth={1.75} /><span>Calcular Frete</span></h2>
        <form action="/carrinho" method="get" noValidate className="mt-3">
          {carrinho.cupomAplicado && <input type="hidden" name="cupomCodigo" value={carrinho.cupomAplicado} />}
          <label htmlFor="cep-carrinho" className="block text-sm font-medium text-foreground">CEP de entrega</label>
          <div className="mt-1.5 flex items-center gap-2">
            <Input id="cep-carrinho" key={`cep-${cepValor}`} name="cep" type="text" inputMode="numeric" autoComplete="postal-code" maxLength={9} defaultValue={cepValor} placeholder="00000-000" aria-invalid={!!erroCep} aria-describedby={erroCep ? 'cep-erro' : undefined} className="code flex-1" />
            <Button type="submit" variant="outline">Calcular</Button>
          </div>
          {erroCep && <p id="cep-erro" role="alert" className="mt-2 text-xs font-medium text-destructive">{erroCep}</p>}
        </form>
        {frete && (
          <div role="status" aria-live="polite" className="mt-3 rounded-lg bg-muted p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="font-medium text-foreground">Região de Frete {frete.regiaoFreteDigito} · CEP <span className="code">{formatarCep(frete.cep)}</span></span><span className={frete.freteGratis ? 'num font-semibold text-success' : 'num font-semibold text-foreground'}>{frete.freteGratis ? 'Grátis' : formatarCentavosBrl(frete.valorCentavos)}</span></div>
            <p className="mt-1 text-xs text-muted-foreground">Prazo estimado: <strong className="num text-foreground">até {frete.prazoEntregaDiasUteis} {frete.prazoEntregaDiasUteis === 1 ? 'dia útil' : 'dias úteis'}</strong> · Peso total: <span className="num">{formatarPeso(frete.pesoTotalGramas)}</span></p>
          </div>
        )}
      </section>
    </div>
  );
}