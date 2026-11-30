// [UC-CAT-02] [UC-CAT-03] [RN-CAT-11] [D-21] Botão "Comparar" na PDP compartilhando o mesmo estado do comparador de CardProduto.
'use client';

import { useState } from 'react';
import { Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { alternarProdutoComparacao, type ItemComparacao, useComparador } from '@/lib/comparador-store';
import { cn } from '@/lib/utils';

export interface BotaoCompararProdutoProps {
  readonly item: ItemComparacao;
}

export function BotaoCompararProduto({ item }: BotaoCompararProdutoProps) {
  const [avisoLocal, setAvisoLocal] = useState('');
  const comparador = useComparador();
  const selecionado = comparador.itens.some((i) => i.id === item.id);
  const avisoVisivel = avisoLocal && comparador.feedback?.mensagem === avisoLocal ? avisoLocal : '';

  function aoAlternar() {
    const res = alternarProdutoComparacao(item);
    setAvisoLocal(res.ok ? '' : res.mensagem);
  }

  return (
    <div>
      <Button
        type="button"
        variant={selecionado ? 'secondary' : 'outline'}
        aria-pressed={selecionado}
        onClick={aoAlternar}
        className={cn('w-full sm:w-auto', selecionado && 'border-primary bg-primary-soft text-primary-text')}
      >
        <Scale aria-hidden="true" className="size-4" strokeWidth={1.75} />
        <span>Comparar</span>
      </Button>
      <p role="status" aria-live="polite" className={avisoVisivel ? 'mt-2 text-xs font-medium text-warning' : 'sr-only'}>
        {avisoVisivel}
      </p>
    </div>
  );
}
