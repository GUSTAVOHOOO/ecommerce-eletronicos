import Link from 'next/link';
import type { ChipFiltroAtivo } from '@/lib/catalogo-url';
import { cn } from '@/lib/utils';

export interface ChipsFiltrosAtivosProps {
  chips: readonly ChipFiltroAtivo[];
  hrefLimparTodos?: string;
  className?: string;
}

export function ChipsFiltrosAtivos({ chips, hrefLimparTodos, className }: ChipsFiltrosAtivosProps) {
  if (chips.length === 0) return null;
  return (
    <div role="region" aria-label="Filtros aplicados" className={cn('flex flex-wrap items-center gap-2', className)}>
      {chips.map((chip) => (
        <Link
          key={chip.chave}
          href={chip.hrefRemover}
          aria-label={`Remover filtro ${chip.rotulo}`}
          className="tap inline-flex items-center gap-2 rounded-full bg-primary-soft px-3.5 text-xs font-semibold text-primary-text transition-colors duration-[120ms] ease-snappy hover:bg-muted"
        >
          <span>{chip.rotulo}</span>
          <span aria-hidden="true">×</span>
        </Link>
      ))}
      {hrefLimparTodos && (
        <Link href={hrefLimparTodos} className="tap inline-flex items-center rounded-lg px-3 text-xs font-semibold text-foreground underline hover:bg-muted">
          Limpar todos
        </Link>
      )}
    </div>
  );
}
