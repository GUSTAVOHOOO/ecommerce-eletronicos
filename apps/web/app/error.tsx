'use client';

// [API-11] [ROTA-21] Tela de erro recuperável em pt-BR sem expor detalhes técnicos ao Usuário.
import { useEffect } from 'react';
import { CLS_BTN_OUTLINE, CLS_BTN_PRIMARIO, IconeRecarregar, obterReferenciaSegura } from '@/components/estados/erro-util';

export default function ErroRota({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const referencia = obterReferenciaSegura(error);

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
        {referencia ? (
          <div className="mt-4 rounded-lg bg-muted p-3">
            <p className="text-xs text-muted-foreground">
              Referência do atendimento: <span className="code [overflow-wrap:anywhere] text-foreground">{referencia}</span>
            </p>
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-2">
          <button type="button" onClick={() => (retry ?? reset)?.()} className={CLS_BTN_PRIMARIO}>
            <IconeRecarregar />
            <span>Tentar de novo</span>
          </button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- recarga completa em error boundary raiz sem duplicar next/link no JS de todas as rotas */}
          <a href="/" className={CLS_BTN_OUTLINE}>
            Voltar à página inicial
          </a>
        </div>
      </section>
    </main>
  );
}
