'use client';
import { useEffect, useRef, useState } from 'react';
import { limparAvisosUniaoCarrinho } from '@/app/(loja)/carrinho/actions';
import { AvisosCarrinho } from '@/components/carrinho/AvisosCarrinho';
import type { AvisoCarrinhoSaida } from '@/lib/schemas/carrinho';

export function mesclarAvisosCarrinho(atuais: readonly AvisoCarrinhoSaida[], flash: readonly AvisoCarrinhoSaida[]): AvisoCarrinhoSaida[] {
  const vistos = new Set(atuais.map((a) => `${a.tipo}:${a.produtoId ?? ''}`));
  return [...atuais, ...flash.filter((a) => { const k = `${a.tipo}:${a.produtoId ?? ''}`; if (vistos.has(k)) return false; vistos.add(k); return true; })];
}

export function LimparAvisosUniao({ atuais, flash }: Readonly<{ atuais: readonly AvisoCarrinhoSaida[]; flash: readonly AvisoCarrinhoSaida[] }>) {
  const [retidos] = useState(flash);
  const limpou = useRef(false);
  useEffect(() => { if (flash.length > 0 && !limpou.current) { limpou.current = true; void limparAvisosUniaoCarrinho(); } }, [flash.length]);
  return <AvisosCarrinho avisos={mesclarAvisosCarrinho(atuais, retidos)} />;
}
