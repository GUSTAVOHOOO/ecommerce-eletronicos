'use client';

import { useEffect } from 'react';
import { CLS_BTN_OUTLINE, CLS_BTN_PRIMARIO, IconeRecarregar, obterReferenciaSegura } from '@/components/estados/erro-util';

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
      {referencia ? (
        <div className="mt-4 rounded-lg bg-muted p-3">
          <p className="text-xs text-muted-foreground">Referência de diagnóstico: <span className="code [overflow-wrap:anywhere] text-foreground">{referencia}</span></p>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" onClick={() => (retry ?? reset)?.()} className={CLS_BTN_PRIMARIO}><IconeRecarregar /><span>Tentar de novo</span></button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- recarga completa em error boundary da loja sem aumentar JS cliente da Home */}
        <a href="/" className={CLS_BTN_OUTLINE}>Voltar à página inicial</a>
      </div>
    </section>
  );
}
