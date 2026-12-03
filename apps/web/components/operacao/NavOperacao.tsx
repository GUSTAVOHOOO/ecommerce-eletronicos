'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, ClipboardList } from 'lucide-react';

const LINKS = [{ href: '/operacao/pedidos', rotulo: 'Fila de Pedidos', Icone: ClipboardList }, { href: '/operacao/notificacoes', rotulo: 'Notificações', Icone: Bell }] as const;
const ATIVO = 'tap inline-flex items-center gap-2 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-text transition-colors duration-[120ms] ease-snappy';
const BASE = 'tap inline-flex items-center gap-2 rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';

export function NavOperacao() {
  const pathname = usePathname() ?? '';
  return (
    <nav aria-label="Navegação do Operador Logístico" className="flex flex-wrap gap-2 lg:flex-col">
      {LINKS.map(({ href, rotulo, Icone }) => {
        const ativo = pathname === href || pathname.startsWith(`${href}/`);
        return <Link key={href} href={href} prefetch={false} aria-current={ativo ? 'page' : undefined} className={ativo ? ATIVO : BASE}><Icone aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>{rotulo}</span></Link>;
      })}
    </nav>
  );
}
