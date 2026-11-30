'use client';

// [PROD-05] Tratamento de erro fatal do layout raiz em pt-BR.
import { CLS_BTN_OUTLINE, CLS_BTN_PRIMARIO, IconeRecarregar, obterReferenciaSegura } from '@/components/estados/erro-util';

export default function ErroGlobal({ error, retry, reset }: { error: unknown; retry?: () => void; reset?: () => void }) {
  const referencia = obterReferenciaSegura(error);
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <main className="mx-auto flex min-h-dvh max-w-xl items-center px-4 py-12">
          <section role="alert" className="w-full rounded-xl bg-card p-6 shadow-hairline">
            <p className="text-xs font-semibold uppercase tracking-wide text-destructive">Falha na aplicação</p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Algo inesperado aconteceu</h1>
            <p className="mt-2 text-sm text-muted-foreground">Não foi possível iniciar a página agora. Tente recarregar a aplicação.</p>
            {referencia ? <p className="mt-3 text-xs text-muted-foreground">Referência do atendimento: <span className="code [overflow-wrap:anywhere] text-foreground">{referencia}</span></p> : null}
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" onClick={() => (retry ?? reset)?.()} className={CLS_BTN_PRIMARIO}><IconeRecarregar /><span>Tentar de novo</span></button>
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- global-error substitui o layout raiz e evita duplicar next/link no JS de todas as rotas */}
              <a href="/" className={CLS_BTN_OUTLINE}>Ir para a loja</a>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
