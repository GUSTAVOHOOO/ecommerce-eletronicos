'use client';

import { useState } from 'react';
import { Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { alternarProdutoComparacao, type ItemComparacao, useComparador } from '@/lib/comparador-store';
import { cn } from '@/lib/utils';

export interface BotaoDesejosCardProps {
  produtoId: string; produtoNome: string; naListaDesejos: boolean; carregandoAcao: boolean;
  onAlternarListaDesejos?: (produtoId: string) => void;
}

export function BotaoDesejosCard({ produtoId, produtoNome, naListaDesejos, carregandoAcao, onAlternarListaDesejos }: BotaoDesejosCardProps) {
  return (
    <Button type="button" variant="outline" size="icon" aria-pressed={naListaDesejos} aria-label={naListaDesejos ? `Remover ${produtoNome} da Lista de Desejos` : `Adicionar ${produtoNome} à Lista de Desejos`} disabled={carregandoAcao} onClick={() => onAlternarListaDesejos?.(produtoId)} className={cn('absolute right-2 top-2 rounded-full bg-card/90 backdrop-blur', naListaDesejos && 'border-primary text-primary-text')}>
      <Heart aria-hidden="true" className={cn('size-4', naListaDesejos && 'fill-current')} strokeWidth={1.75} />
    </Button>
  );
}

export interface AcoesCardProdutoProps {
  item: ItemComparacao; variante: 'grade' | 'listaDesejos'; disponivel: boolean;
  selecionadoParaComparar: boolean; comparacaoBloqueada: boolean; carregandoAcao: boolean;
  onAdicionarCarrinho?: (produtoId: string) => void;
  onAlternarListaDesejos?: (produtoId: string) => void;
  onAlternarComparacao?: (produtoId: string) => void;
}

export function AcoesCardProduto({
  item, variante, disponivel, selecionadoParaComparar, comparacaoBloqueada, carregandoAcao,
  onAdicionarCarrinho, onAlternarListaDesejos, onAlternarComparacao,
}: AcoesCardProdutoProps) {
  const [avisoComparacao, setAvisoComparacao] = useState('');
  const comparador = useComparador();
  const controlado = onAlternarComparacao !== undefined || comparacaoBloqueada;
  const selecionado = controlado ? selecionadoParaComparar : comparador.itens.some((i) => i.id === item.id);

  function aoAlternarComparacao() {
    if (controlado) {
      if (!selecionado && comparacaoBloqueada) { setAvisoComparacao('Limite de 4 Produtos atingido na comparação.'); return; }
      setAvisoComparacao('');
      onAlternarComparacao?.(item.id);
      return;
    }
    const res = alternarProdutoComparacao(item);
    setAvisoComparacao(res.ok ? '' : res.mensagem);
  }

  return (
    <>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        {disponivel ? (
          <Button type="button" className="min-w-0 flex-1" disabled={carregandoAcao} onClick={() => onAdicionarCarrinho?.(item.id)}>
            {variante === 'listaDesejos' ? 'Mover para o Carrinho' : 'Adicionar ao Carrinho'}
          </Button>
        ) : (
          <Button type="button" className="min-w-0 flex-1" disabled>Indisponível</Button>
        )}
        {variante === 'listaDesejos' ? (
          <Button type="button" variant="outline" className="shrink-0" disabled={carregandoAcao} onClick={() => onAlternarListaDesejos?.(item.id)}>Remover</Button>
        ) : (
          <Button type="button" variant={selecionado ? 'secondary' : 'outline'} aria-pressed={selecionado} className={cn('shrink-0', selecionado && 'border-primary bg-primary-soft text-primary-text')} onClick={aoAlternarComparacao}>Comparar</Button>
        )}
      </div>
      <p role="status" aria-live="polite" className={avisoComparacao ? 'mt-2 text-xs font-medium text-warning' : 'sr-only'}>{avisoComparacao}</p>
    </>
  );
}
