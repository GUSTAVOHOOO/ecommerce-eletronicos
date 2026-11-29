'use client';

import { useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface CategoriaNavegacao {
  id?: string;
  nome: string;
  slug: string;
  subcategorias?: ReadonlyArray<{ id?: string; nome: string; slug: string }>;
}

export function normalizarTextoBusca(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function resolverDestinoBusca(termo: string, categorias: readonly CategoriaNavegacao[]): string | null {
  const limpo = termo.trim();
  if (!limpo) return null;
  const alvo = normalizarTextoBusca(limpo);
  const todas = [...categorias, ...categorias.flatMap((item) => item.subcategorias ?? [])];
  const exata = todas.find((item) => normalizarTextoBusca(item.nome) === alvo);
  return exata
    ? `/categorias/${encodeURIComponent(exata.slug)}`
    : `/busca?${new URLSearchParams({ q: limpo }).toString()}`;
}

export interface BarraBuscaProps {
  categorias: readonly CategoriaNavegacao[];
  valorInicial?: string;
  className?: string;
}

export function BarraBusca({ categorias, valorInicial = '', className }: BarraBuscaProps) {
  const router = useRouter();
  const campoId = useId();
  const [termo, setTermo] = useState(valorInicial);

  function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const destino = resolverDestinoBusca(termo, categorias);
    if (destino) router.push(destino);
  }

  return (
    <form action="/busca" method="get" role="search" aria-label="Buscar produtos" onSubmit={aoEnviar} className={cn('flex w-full items-center gap-2', className)}>
      <label htmlFor={campoId} className="sr-only">Buscar produtos</label>
      <Input id={campoId} name="q" type="search" value={termo} onChange={(e) => setTermo(e.target.value)} autoComplete="off" enterKeyHint="search" placeholder="Buscar notebooks, fones, monitores..." className="flex-1" />
      <Button type="submit" className="shrink-0">
        <Search aria-hidden="true" className="size-4" strokeWidth={1.75} />
        <span>Buscar</span>
      </Button>
    </form>
  );
}
