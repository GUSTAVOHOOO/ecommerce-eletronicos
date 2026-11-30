'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface EspecificacaoItem { nome: string; valor: string; ordem: number; }
export interface EspecificacoesProdutoProps { produtoNome: string; especificacoes: readonly EspecificacaoItem[]; }

export function EspecificacoesProduto({ produtoNome, especificacoes }: EspecificacoesProdutoProps) {
  const [aberto, setAberto] = useState(false);
  const ordenadas = [...especificacoes].sort((a, b) => a.ordem - b.ordem);
  return (
    <section id="especificacoes" aria-labelledby="titulo-especificacoes" className="rounded-xl bg-card shadow-hairline">
      <h2 id="titulo-especificacoes" className="text-lg font-semibold tracking-tight text-foreground">
        <button type="button" aria-expanded={aberto} aria-controls="painel-especificacoes" onClick={() => setAberto((v) => !v)} className="tap flex w-full items-center justify-between px-5 py-3 text-left md:hidden"><span>Especificações técnicas</span><ChevronDown aria-hidden="true" className={cn('size-5 text-muted-foreground transition-transform duration-[160ms] ease-snappy', aberto && 'rotate-180')} strokeWidth={1.75} /></button>
        <span className="hidden px-5 py-4 md:block">Especificações técnicas</span>
      </h2>
      <div id="painel-especificacoes" className={cn('border-t border-border p-4 sm:p-5', aberto ? 'block' : 'hidden md:block')}>
        {ordenadas.length > 0 ? <div role="region" aria-label="Tabela de Especificações do Produto" tabIndex={0} className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm"><caption className="sr-only">Especificações técnicas de {produtoNome}</caption><tbody className="divide-y divide-border">{ordenadas.map((item, i) => <tr key={`${item.ordem}-${item.nome}`} className={i % 2 === 1 ? 'bg-background' : undefined}><th scope="row" className="w-2/5 px-3 py-2.5 font-medium text-muted-foreground">{item.nome}</th><td className="px-3 py-2.5 font-medium text-foreground">{item.valor}</td></tr>)}</tbody></table></div> : <p role="status" className="text-sm text-muted-foreground">Nenhuma especificação técnica cadastrada para este produto.</p>}
      </div>
    </section>
  );
}
