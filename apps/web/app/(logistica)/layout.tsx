import { Suspense } from 'react';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { AlternadorTema } from '@/components/AlternadorTema';
import { SinoNotificacoes } from '@/components/notificacoes/SinoNotificacoes';
import { NavOperacao } from '@/components/operacao/NavOperacao';
import { exigirPapel } from '@/lib/dal';
import { sair } from '@/lib/sair';

export default async function LayoutLogistica({ children }: Readonly<{ children: React.ReactNode }>) {
  const usuario = await exigirPapel('OPERADOR_LOGISTICO', { retorno: '/operacao/pedidos' });
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
          <Link href="/operacao/pedidos" prefetch={false} className="tap inline-flex min-w-0 items-center gap-2 rounded-lg px-2 font-semibold tracking-tight text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"><span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground">V</span><span className="truncate text-sm sm:text-base">Volt Eletrônicos</span></Link>
          <span className="hidden rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground sm:inline-flex">Área Operacional</span>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden rounded-lg border border-border bg-muted px-3 py-1.5 text-xs lg:block"><p className="font-semibold text-foreground">{usuario.nome}</p><p className="text-muted-foreground">Operador Logístico</p></div>
            <Suspense fallback={null}><SinoNotificacoes /></Suspense>
            <AlternadorTema />
            <form action={sair}><button type="submit" className="tap inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"><LogOut aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Sair</span></button></form>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
        <aside className="border-b border-border bg-card p-3 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0 lg:p-4"><p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Logística</p><NavOperacao /></aside>
        <main id="conteudo" className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
