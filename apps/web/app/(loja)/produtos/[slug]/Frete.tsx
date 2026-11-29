'use client';
import { useActionState, useEffect, useRef } from 'react';
import { calcularFrete } from './actions';
const moeda = (n: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n / 100);
export function Frete({ produtoId }: { produtoId: string }) {
  const [estado, action, pendente] = useActionState(calcularFrete, {});
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (estado.erro) input.current?.focus();
  }, [estado]);
  return (
    <form action={action} className="space-y-2">
      <label htmlFor="cep" className="block font-semibold">
        Calcule o frete e prazo
      </label>
      <input type="hidden" name="produtoId" value={produtoId} />
      <div className="flex gap-2">
        <input
          ref={input}
          id="cep"
          name="cep"
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
          aria-invalid={!!estado.erro}
          aria-describedby={estado.erro ? 'erro-cep' : undefined}
          className="min-h-12 min-w-0 flex-1 rounded-lg border border-input bg-card px-3"
        />
        <button
          disabled={pendente}
          className="min-h-12 rounded-lg border border-input px-4 font-semibold"
        >
          {pendente ? 'Calculando…' : 'Calcular'}
        </button>
      </div>
      {estado.erro && (
        <p id="erro-cep" role="alert" className="text-sm text-destructive">
          {estado.erro}
        </p>
      )}
      {estado.resultado && (
        <p role="status" className="text-sm">
          {estado.resultado.freteGratis ? 'Frete grátis' : moeda(estado.resultado.valorCentavos)} ·
          até {estado.resultado.prazoEntregaDiasUteis} dias úteis
          {estado.resultado.faltaParaFreteGratisCentavos > 0 &&
            ` · Faltam ${moeda(estado.resultado.faltaParaFreteGratisCentavos)} para frete grátis`}
        </p>
      )}
    </form>
  );
}
