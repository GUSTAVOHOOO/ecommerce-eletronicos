import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import type { UsuarioConta } from '@/lib/auth';
import { BotaoReenviarVerificacao } from './BotaoReenviarVerificacao';

export function EtapaIdentificacao({ usuario }: { usuario: Pick<UsuarioConta, 'nome' | 'email' | 'emailVerificado'> }) {
  return (
    <section aria-labelledby="titulo-etapa-identificacao" className="rounded-xl bg-card p-5 shadow-hairline">
      <h2 id="titulo-etapa-identificacao" className="text-lg font-semibold">1. Identificação do Cliente</h2>
      <dl className="mt-4 space-y-2 text-sm">
        <div><dt className="text-muted-foreground">Cliente</dt><dd className="font-medium [overflow-wrap:anywhere]">{usuario.nome}</dd></div>
        <div><dt className="text-muted-foreground">E-mail</dt><dd className="font-medium [overflow-wrap:anywhere]">{usuario.email}</dd></div>
      </dl>
      {usuario.emailVerificado ? (
        <div className="mt-4 space-y-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success"><CheckCircle2 aria-hidden="true" className="size-4" />E-mail verificado</p>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4"><Link href="/carrinho" className="tap inline-flex items-center rounded-lg border border-border-strong px-4 text-sm font-medium hover:bg-muted">Voltar ao Carrinho</Link><Link href="/checkout?etapa=endereco" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Continuar para Endereço</Link></div>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div role="alert" className="rounded-xl border border-warning-strong bg-warning-soft p-4"><p className="text-sm font-semibold text-warning">Verifique seu e-mail antes de continuar</p><p className="mt-1 text-sm text-foreground">Confirme o link enviado para <strong>{usuario.email}</strong> para liberar o pedido. Só um Cliente com e-mail verificado pode concluir a compra.</p><BotaoReenviarVerificacao /></div>
          <div className="border-t border-border pt-4"><Link href="/carrinho" className="tap inline-flex items-center rounded-lg border border-border-strong px-4 text-sm font-medium hover:bg-muted">Voltar ao Carrinho</Link></div>
        </div>
      )}
    </section>
  );
}
