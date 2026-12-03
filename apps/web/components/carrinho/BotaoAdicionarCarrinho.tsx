'use client';
// [UC-CAR-01] [UC-CAT-02] Botão "Adicionar ao Carrinho" da PDP ligado à Server Action.
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { adicionarItemCarrinho } from '@/app/(loja)/carrinho/actions';
import { Button } from '@/components/ui/button';

export function BotaoAdicionarCarrinho({ produtoId }: Readonly<{ produtoId: string }>) {
  const [fb, setFb] = useState<{ ok: boolean; texto: string } | null>(null);
  const [pendente, iniciar] = useTransition();
  const aoAdicionar = () => iniciar(async () => {
    setFb(null);
    const r = await adicionarItemCarrinho({ produtoId, quantidade: 1 });
    setFb(r.ok ? { ok: true, texto: 'Produto adicionado ao Carrinho.' } : { ok: false, texto: r.erro });
  });
  return (
    <div className="space-y-2">
      <Button type="button" className="w-full" disabled={pendente} aria-busy={pendente} onClick={aoAdicionar}><ShoppingCart aria-hidden="true" className="size-4" strokeWidth={1.75} /><span>{pendente ? 'Adicionando...' : 'Adicionar ao Carrinho'}</span></Button>
      <div aria-live="polite">{fb && <p role={fb.ok ? 'status' : 'alert'} className={fb.ok ? 'text-xs font-medium text-success' : 'text-xs font-medium text-destructive'}>{fb.texto}{fb.ok && <> <Link href="/carrinho" className="underline">Ver Carrinho</Link></>}</p>}</div>
    </div>
  );
}
