'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertTriangle, Bell, FolderTree, LayoutDashboard, MessageSquare, Package, ShoppingBag, Store, Ticket, Truck, Users } from 'lucide-react';

const LINKS = [
  { href: '/admin', rotulo: 'Dashboard', Icone: LayoutDashboard }, { href: '/admin/pedidos', rotulo: 'Pedidos e Estornos', Icone: ShoppingBag }, { href: '/admin/ocorrencias', rotulo: 'Ocorrências', Icone: AlertTriangle }, { href: '/admin/categorias', rotulo: 'Categorias', Icone: FolderTree }, { href: '/admin/produtos', rotulo: 'Produtos', Icone: Package },
  { href: '/admin/cupons', rotulo: 'Cupons', Icone: Ticket }, { href: '/admin/frete', rotulo: 'Frete e Limites', Icone: Truck }, { href: '/admin/avaliacoes', rotulo: 'Avaliações', Icone: MessageSquare }, { href: '/admin/contas-internas', rotulo: 'Contas internas', Icone: Users }, { href: '/admin/notificacoes', rotulo: 'Notificações', Icone: Bell },
] as const;
const ATIVO = 'tap inline-flex items-center gap-2 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-text transition-colors duration-[120ms] ease-snappy';
const BASE = 'tap inline-flex items-center gap-2 rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';

export function NavAdmin() {
  const pathname = usePathname() ?? '';
  return (
    <nav aria-label="Navegação do Painel do Administrador" className="flex flex-wrap gap-1.5 lg:flex-col">
      {LINKS.map(({ href, rotulo, Icone }) => { const ativo = href === '/admin' ? pathname === '/admin' : pathname === href || pathname.startsWith(`${href}/`); return <Link key={href} href={href} prefetch={false} aria-current={ativo ? 'page' : undefined} className={ativo ? ATIVO : BASE}><Icone aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>{rotulo}</span></Link>; })}
      <div className="my-1 hidden border-t border-border lg:block" aria-hidden="true" />
      <Link href="/" prefetch={false} className={BASE}><Store aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Vitrine</span></Link>
    </nav>
  );
}
