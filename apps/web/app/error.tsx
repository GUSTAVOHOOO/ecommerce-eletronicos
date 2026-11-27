'use client';

// [API-11] [ROTA-21] Tela de erro recuperável em pt-BR sem expor detalhes técnicos ao Usuário.
import { useEffect } from 'react';
import Link from 'next/link';

export default function ErroRota({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error && 'digest' in error && typeof error.digest === 'string'
      ? error.digest
      : null;

  return (
    <main id="conteudo" className="mx-auto flex min-h-[60dvh] max-w-xl items-center px-4 py-12">
      <section
        role="alert"
        className="w-full rounded-xl bg-card p-6 shadow-hairline"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-destructive">
          Erro temporário
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
          Não foi possível carregar esta página
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ocorreu uma instabilidade ao processar sua solicitação. Tente novamente em instantes.
        </p>
        {digest ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Referência do atendimento: <span className="code">{digest}</span>
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => retry()}
            className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-[background-color,transform] duration-[120ms] ease-snappy hover:bg-primary-hover active:scale-[0.98]"
          >
            Tentar de novo
          </button>
          <Link
            href="/"
            className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"
          >
            Voltar à página inicial
          </Link>
        </div>
      </section>
    </main>
  );
}
