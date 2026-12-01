export const CLS_BTN_PRIMARIO =
  'tap inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[background-color,transform] duration-[120ms] ease-snappy hover:bg-primary-hover active:scale-[0.98]';

export const CLS_BTN_OUTLINE =
  'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';

export function obterReferenciaSegura(erro: unknown): string | null {
  if (typeof erro !== 'object' || erro === null) return null;
  if ('digest' in erro && typeof erro.digest === 'string' && erro.digest) return erro.digest;
  if ('correlationId' in erro && typeof erro.correlationId === 'string' && erro.correlationId) return erro.correlationId;
  return null;
}

export function IconeRecarregar() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" />
    </svg>
  );
}
