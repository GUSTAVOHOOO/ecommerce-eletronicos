'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Heart, Lock, MapPin, Package, Shield, Star, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { PapelConta } from '@/lib/schemas/conta';
import { cn } from '@/lib/utils';

const LIMITE_ENDERECOS = 5;

type SecaoConta = 'meus-dados' | 'seguranca' | 'privacidade';
type RotaMenuConta = '/conta' | '/enderecos' | '/pedidos' | '/lista-desejos' | '/avaliacoes';

export interface ItemMenuConta {
  id: SecaoConta | 'enderecos' | 'meus-pedidos' | 'lista-desejos' | 'avaliacoes';
  rotulo: string;
  href: string;
  rota: RotaMenuConta;
  somenteCliente?: boolean;
}

export const ITENS_MENU_CONTA: readonly ItemMenuConta[] = [
  { id: 'meus-dados', rotulo: 'Meus dados', href: '/conta#meus-dados', rota: '/conta' },
  { id: 'seguranca', rotulo: 'Segurança', href: '/conta#seguranca', rota: '/conta' },
  { id: 'enderecos', rotulo: 'Endereços', href: '/enderecos', rota: '/enderecos', somenteCliente: true },
  { id: 'meus-pedidos', rotulo: 'Meus pedidos', href: '/pedidos', rota: '/pedidos', somenteCliente: true },
  { id: 'lista-desejos', rotulo: 'Lista de desejos', href: '/lista-desejos', rota: '/lista-desejos', somenteCliente: true },
  { id: 'avaliacoes', rotulo: 'Minhas avaliações', href: '/avaliacoes', rota: '/avaliacoes', somenteCliente: true },
  { id: 'privacidade', rotulo: 'Privacidade', href: '/conta#privacidade', rota: '/conta', somenteCliente: true },
] as const;

const ICONES_ITEM = {
  'meus-dados': User,
  seguranca: Lock,
  enderecos: MapPin,
  'meus-pedidos': Package,
  'lista-desejos': Heart,
  avaliacoes: Star,
  privacidade: Shield,
} as const;

function secaoPorHash(hash: string): SecaoConta {
  if (hash === '#seguranca') return 'seguranca';
  if (hash === '#privacidade') return 'privacidade';
  return 'meus-dados';
}

export function MenuConta({
  papel,
  rotaInicial,
  totalEnderecos,
}: {
  papel: PapelConta;
  rotaInicial: RotaMenuConta;
  totalEnderecos?: number;
}) {
  // [ROTA-13] [ROTA-17] Destaque ativo sincronizado com a rota e seção corrente.
  const pathname = usePathname() || rotaInicial;
  const [secaoConta, setSecaoConta] = useState<SecaoConta>('meus-dados');

  useEffect(() => {
    if (pathname !== '/conta') return;
    const atualizar = () => setSecaoConta(secaoPorHash(window.location.hash));
    atualizar();
    window.addEventListener('hashchange', atualizar);
    return () => window.removeEventListener('hashchange', atualizar);
  }, [pathname]);

  const itens = ITENS_MENU_CONTA.filter((item) => !item.somenteCliente || papel === 'CLIENTE');

  return (
    <nav aria-label="Menu da conta" className="flex flex-wrap gap-2 lg:flex-col">
      {itens.map((item) => {
        const Icone = ICONES_ITEM[item.id];
        const ehSecaoConta = item.rota === '/conta';
        const ativo = ehSecaoConta ? pathname === '/conta' && secaoConta === item.id : pathname === item.rota;
        return (
          <Link
            key={item.id}
            href={item.href}
            prefetch={false}
            aria-current={ativo ? (ehSecaoConta ? 'location' : 'page') : undefined}
            onClick={ehSecaoConta ? () => setSecaoConta(secaoPorHash(`#${item.id}`)) : undefined}
            className={cn(
              'tap inline-flex items-center justify-between gap-2 rounded-lg border px-3 text-sm transition-colors duration-[120ms] ease-snappy lg:w-full',
              ativo
                ? 'border-transparent bg-primary-soft font-semibold text-primary-text'
                : 'border-border-strong bg-card font-medium text-foreground hover:bg-muted lg:border-transparent lg:bg-transparent',
            )}
          >
            <span className="inline-flex items-center gap-2.5">
              <Icone aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
              <span>{item.rotulo}</span>
            </span>
            {item.id === 'enderecos' && totalEnderecos !== undefined && (
              <Badge variant="secondary" className="num px-2 py-0.5">{totalEnderecos}/{LIMITE_ENDERECOS}</Badge>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
