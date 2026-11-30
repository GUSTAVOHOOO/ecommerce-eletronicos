'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

function obterReferenciaSegura(erro: unknown): string | null {
  if (typeof erro !== 'object' || erro === null) return null;
  if ('digest' in erro && typeof erro.digest === 'string' && erro.digest) return erro.digest;
  if ('correlationId' in erro && typeof erro.correlationId === 'string' && erro.correlationId) return erro.correlationId;
  return null;
}

export default function ErroLoja({ error, retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const referencia = obterReferenciaSegura(error);

  return (
    <section role="alert" aria-labelledby="titulo-erro-loja" className="mx-auto my-8 max-w-xl rounded-xl bg-card p-6 shadow-hairline">
      <p className="text-xs font-semibold uppercase tracking-wide text-destructive">Erro temporário</p>
      <h1 id="titulo-erro-loja" className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Não foi possível carregar o catálogo</h1>
      <p className="mt-2 text-sm text-muted-foreground">Ocorreu uma instabilidade ao buscar os produtos da loja. Tente novamente em instantes.</p>
      {referencia ? <p className="mt-3 text-xs text-muted-foreground">Referência de diagnóstico: <span className="code">{referencia}</span></p> : null}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button type="button" onClick={() => (retry ?? reset)?.()}>Tentar de novo</Button>
        <Link href="/" className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">
          Voltar à página inicial
        </Link>
      </div>
    </section>
  );
}
