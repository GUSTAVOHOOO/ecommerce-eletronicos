'use client';
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { Input } from '@/components/ui/input';

const FAIXAS = [0.25, 0.5, 0.75, 1] as const;

export function SenhaCampo({
  id, rotulo, rotuloAlternar, placeholder, ajuda, erro, minimo, valor = '', registro,
}: {
  id: string; rotulo: string; rotuloAlternar: string; placeholder: string;
  ajuda?: string; erro?: string; minimo?: number; valor?: string; registro: UseFormRegisterReturn;
}) {
  const [mostrar, setMostrar] = useState(false);
  const ids = [ajuda && `${id}-ajuda`, erro && `${id}-erro`].filter(Boolean).join(' ') || undefined;
  const tamanho = valor.length;
  const excesso = tamanho > 64;
  const ok = minimo !== undefined && tamanho >= minimo && !excesso;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="block text-sm font-medium text-foreground">{rotulo}</label>
        {minimo !== undefined && (
          <span className="num text-xs font-medium text-muted-foreground">{tamanho} / {minimo} mínimo (máx. 64)</span>
        )}
      </div>
      <div className="relative">
        <Input
          id={id} type={mostrar ? 'text' : 'password'} autoComplete="new-password" placeholder={placeholder}
          className="pr-14" aria-invalid={!!erro} aria-describedby={ids} {...registro}
        />
        <button
          type="button" aria-pressed={mostrar} onClick={() => setMostrar((atual) => !atual)}
          className="tap absolute right-0 top-0 inline-flex items-center justify-center rounded-r-lg px-3 text-muted-foreground transition-colors duration-[120ms] ease-snappy hover:text-foreground"
        >
          <span className="sr-only">{mostrar ? `Ocultar ${rotuloAlternar}` : `Mostrar ${rotuloAlternar}`}</span>
          {mostrar ? <EyeOff aria-hidden="true" className="size-5" strokeWidth={1.75} /> : <Eye aria-hidden="true" className="size-5" strokeWidth={1.75} />}
        </button>
      </div>
      {minimo !== undefined && (
        <div aria-hidden="true" className="grid grid-cols-4 gap-1">
          {FAIXAS.map((faixa, indice) => {
            const ativo = tamanho > 0 && (indice === 0 || excesso || ok || tamanho >= minimo * faixa);
            const cor = !ativo ? 'bg-muted' : excesso ? 'bg-destructive' : ok ? 'bg-success' : 'bg-primary';
            return <span key={faixa} className={`h-1.5 rounded-full transition-colors duration-[120ms] ease-snappy ${cor}`} />;
          })}
        </div>
      )}
      {ajuda && <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">{ajuda}</p>}
      {erro && <p id={`${id}-erro`} role="alert" className="text-sm font-medium text-destructive">{erro}</p>}
    </div>
  );
}
