import type { Metadata } from 'next';
import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { AlternadorTema } from '@/components/AlternadorTema';
import { ListaNotificacoes } from '@/components/notificacoes/ListaNotificacoes';
import { exigirPapel } from '@/lib/dal';
import { listarNotificacoes } from '@/lib/notificacoes';
import { marcarNotificacaoLida, marcarTodasNotificacoesLidas } from '@/lib/notificacoes-actions';
import { sair } from '@/lib/sair';

export const metadata: Metadata = { title: 'Notificações — Painel do Administrador', description: 'Central de notificações do Administrador da Volt Eletrônicos.' };
const primeiro = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export default async function AdminNotificacoesPage({ searchParams }: { searchParams: Promise<{ page?: string | string[]; apenasNaoLidas?: string | string[] }> }) {
  const usuario = await exigirPapel('ADMINISTRADOR', { retorno: '/admin/notificacoes' });
  const params = await searchParams, pageNum = Number(primeiro(params.page)), page = Number.isInteger(pageNum) && pageNum >= 1 ? pageNum : 1;
  const apenasNaoLidas = primeiro(params.apenasNaoLidas) === '1' || primeiro(params.apenasNaoLidas) === 'true';
  const dados = await listarNotificacoes({ page, apenasNaoLidas, retorno: '/admin/notificacoes' });
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-3 py-2 sm:px-4">
          <Link href="/" prefetch={false} className="tap inline-flex min-w-0 items-center gap-2 rounded-lg px-2 font-semibold tracking-tight text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"><span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-sm font-bold text-primary-foreground">V</span><span className="truncate text-sm sm:text-base">Volt Eletrônicos</span></Link>
          <span className="hidden rounded-full bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-text sm:inline-flex">Painel do Administrador</span>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden rounded-lg border border-border bg-muted px-3 py-1.5 text-xs lg:block"><p className="font-semibold text-foreground">{usuario.nome}</p><p className="text-muted-foreground">Administrador</p></div>
            <AlternadorTema />
            <form action={sair}><button type="submit" className="tap inline-flex items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted"><LogOut aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Sair</span></button></form>
          </div>
        </div>
      </header>
      <main id="conteudo" className="mx-auto w-full max-w-4xl flex-1 px-3 py-6 sm:px-4">
        <ListaNotificacoes itens={dados.itens} page={dados.page} size={dados.size} total={dados.total} totalNaoLidas={dados.totalNaoLidas} caminhoBase="/admin/notificacoes" apenasNaoLidas={apenasNaoLidas} aoMarcarLida={marcarNotificacaoLida} aoMarcarTodas={marcarTodasNotificacoesLidas} />
      </main>
    </div>
  );
}
