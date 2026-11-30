'use client';

import Link from 'next/link';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  LIMITE_COMPARACAO, MINIMO_COMPARACAO, dispensarFeedbackComparacao,
  iniciarNovaComparacao, limparComparador, montarUrlComparar, removerDoComparador, useComparador,
} from '@/lib/comparador-store';

export function BarraComparacao() {
  const { itens, feedback, naPaginaComparar } = useComparador();
  if (naPaginaComparar || (itens.length === 0 && !feedback)) return null;
  const pendente = feedback?.tipo === 'categoria' ? feedback.pendente : undefined;

  return (
    <aside aria-label="Barra de comparação de Produtos" className="sticky bottom-0 z-30 border-t border-border bg-card/95 px-3 py-3 shadow-popover backdrop-blur sm:px-4">
      <div className="mx-auto flex max-w-7xl flex-col gap-2">
        {feedback && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-strong bg-warning-soft px-3 py-2 text-xs text-warning">
            <span className="font-medium">{feedback.mensagem}</span>
            <div className="flex flex-wrap gap-2">
              {pendente && <Button type="button" size="sm" onClick={() => iniciarNovaComparacao(pendente)}>Iniciar nova comparação</Button>}
              <Button type="button" variant="outline" size="sm" onClick={dispensarFeedbackComparacao}>{pendente ? 'Manter atual' : 'Dispensar'}</Button>
            </div>
          </div>
        )}
        {itens.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="num text-xs font-semibold text-muted-foreground">Comparar ({itens.length}/{LIMITE_COMPARACAO})</span>
            <div className="flex flex-1 flex-wrap gap-2">
              {itens.map((item) => (
                <span key={item.id} className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-background pl-3 pr-1 text-xs font-medium text-foreground">
                  <span className="max-w-40 truncate">{item.nome}</span>
                  <button type="button" aria-label={`Remover ${item.nome} da seleção`} onClick={() => removerDoComparador(item.id)} className="tap inline-flex items-center justify-center rounded-md hover:bg-muted">
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={limparComparador}>Limpar</Button>
              {itens.length >= MINIMO_COMPARACAO ? (
                <Link href={montarUrlComparar(itens.map((i) => i.id))} prefetch={false} className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
                  Comparar ({itens.length})
                </Link>
              ) : (
                <Button type="button" disabled>Comparar ({itens.length})</Button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
