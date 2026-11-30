'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Heart, ImageOff, Star } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { alternarProdutoComparacao, useComparador } from '@/lib/comparador-store';
import { cn } from '@/lib/utils';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatarBrl = (centavos: number) => BRL.format(centavos / 100);

export interface CardProdutoProps {
  produto: {
    id: string; nome: string; slug: string; marca: string; categoriaId: string; categoriaNome?: string;
    precoOriginalCentavos: number; precoAtualCentavos: number; emPromocao: boolean;
    emEstoque: boolean; produtoDesativado?: boolean; notaMedia: number | null;
    totalAvaliacoes: number; imagemPrincipalUrl: string | null; maxParcelasSemJuros: number;
  };
  variante?: 'grade' | 'listaDesejos';
  naListaDesejos?: boolean;
  selecionadoParaComparar?: boolean;
  comparacaoBloqueada?: boolean;
  carregandoAcao?: boolean;
  onAdicionarCarrinho?: (produtoId: string) => void;
  onAlternarListaDesejos?: (produtoId: string) => void;
  onAlternarComparacao?: (produtoId: string) => void;
}

export function CardProduto({
  produto, variante = 'grade', naListaDesejos = false, selecionadoParaComparar = false,
  comparacaoBloqueada = false, carregandoAcao = false,
  onAdicionarCarrinho, onAlternarListaDesejos, onAlternarComparacao,
}: CardProdutoProps) {
  const [avisoComparacao, setAvisoComparacao] = useState('');
  const comparador = useComparador();
  const controlado = onAlternarComparacao !== undefined || comparacaoBloqueada;
  const selecionado = controlado ? selecionadoParaComparar : comparador.itens.some((i) => i.id === produto.id);
  const disponivel = produto.emEstoque && !produto.produtoDesativado;
  const descontoPct = produto.emPromocao && produto.precoOriginalCentavos > produto.precoAtualCentavos
    ? Math.round(((produto.precoOriginalCentavos - produto.precoAtualCentavos) / produto.precoOriginalCentavos) * 100) : 0;
  const maxParcelas = Math.min(12, produto.maxParcelasSemJuros, Math.floor(produto.precoAtualCentavos / 5000));
  const valorParcela = maxParcelas >= 2 ? Math.floor(produto.precoAtualCentavos / maxParcelas) : 0;
  const rotuloIndisponivel = produto.produtoDesativado ? 'Indisponível' : 'Esgotado';

  function aoAlternarComparacao() {
    if (controlado) {
      if (!selecionado && comparacaoBloqueada) { setAvisoComparacao('Limite de 4 Produtos atingido na comparação.'); return; }
      setAvisoComparacao('');
      onAlternarComparacao?.(produto.id);
      return;
    }
    const res = alternarProdutoComparacao({ id: produto.id, nome: produto.nome, slug: produto.slug, categoriaId: produto.categoriaId, categoriaNome: produto.categoriaNome });
    setAvisoComparacao(res.ok ? '' : res.mensagem);
  }

  return (
    <article className="flex flex-col rounded-xl border border-transparent bg-card p-4 shadow-hairline transition-colors duration-[120ms] ease-snappy hover:border-border-strong">
      <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-muted">
        {produto.imagemPrincipalUrl ? (
          <Image src={produto.imagemPrincipalUrl} alt={`${produto.nome} — ${produto.marca}`} width={400} height={400} className={cn('h-full w-full object-contain p-2', !disponivel && 'opacity-60')} />
        ) : (
          <div className={cn('flex h-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground', !disponivel && 'opacity-60')}>
            <ImageOff aria-hidden="true" className="size-6" strokeWidth={1.75} />
            <span>Imagem indisponível</span>
          </div>
        )}
        {!disponivel ? (
          <Badge variant="destructive" className="absolute left-2.5 top-2.5">{rotuloIndisponivel}</Badge>
        ) : produto.emPromocao ? (
          <Badge variant="default" className="absolute left-2.5 top-2.5">{descontoPct > 0 ? `-${descontoPct}% Promoção` : 'Promoção'}</Badge>
        ) : null}
        {variante === 'grade' && (
          <Button type="button" variant="outline" size="icon" aria-pressed={naListaDesejos} aria-label={naListaDesejos ? `Remover ${produto.nome} da Lista de Desejos` : `Adicionar ${produto.nome} à Lista de Desejos`} disabled={carregandoAcao} onClick={() => onAlternarListaDesejos?.(produto.id)} className={cn('absolute right-2 top-2 rounded-full bg-card/90 backdrop-blur', naListaDesejos && 'border-primary text-primary-text')}>
            <Heart aria-hidden="true" className={cn('size-4', naListaDesejos && 'fill-current')} strokeWidth={1.75} />
          </Button>
        )}
      </div>
      <p className="mt-3 text-xs font-medium text-muted-foreground">{produto.marca}</p>
      <h3 className="mt-1 text-base font-semibold leading-snug text-foreground">
        <Link href={`/produtos/${encodeURIComponent(produto.slug)}`} className="tap inline-flex items-center rounded-md hover:text-primary-text">{produto.nome}</Link>
      </h3>
      <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
        <Star aria-hidden="true" className="size-4 fill-current text-warning-strong" strokeWidth={1.75} />
        {produto.notaMedia !== null && produto.totalAvaliacoes > 0 ? <span className="num">{produto.notaMedia.toFixed(1).replace('.', ',')} ({produto.totalAvaliacoes})</span> : <span>Sem Avaliações</span>}
      </p>
      <div className="mt-3">
        {produto.emPromocao && produto.precoOriginalCentavos > produto.precoAtualCentavos && (
          <p className="num text-xs text-muted-foreground line-through"><span className="sr-only">De </span>{formatarBrl(produto.precoOriginalCentavos)}</p>
        )}
        <p className="num text-xl font-semibold tracking-tight text-foreground">{formatarBrl(produto.precoAtualCentavos)}</p>
        {maxParcelas >= 2 && <p className="num text-sm text-muted-foreground">em até {maxParcelas}x de {formatarBrl(valorParcela)} sem juros</p>}
      </div>
      <div className="mt-2"><Badge variant={disponivel ? 'success' : 'destructive'}>{disponivel ? 'Em Estoque' : rotuloIndisponivel}</Badge></div>
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
        {disponivel ? (
          <Button type="button" className="min-w-0 flex-1" disabled={carregandoAcao} onClick={() => onAdicionarCarrinho?.(produto.id)}>{variante === 'listaDesejos' ? 'Mover para o Carrinho' : 'Adicionar ao Carrinho'}</Button>
        ) : (
          <Button type="button" className="min-w-0 flex-1" disabled>Indisponível</Button>
        )}
        {variante === 'listaDesejos' ? (
          <Button type="button" variant="outline" className="shrink-0" disabled={carregandoAcao} onClick={() => onAlternarListaDesejos?.(produto.id)}>Remover</Button>
        ) : (
          <Button type="button" variant={selecionado ? 'secondary' : 'outline'} aria-pressed={selecionado} className={cn('shrink-0', selecionado && 'border-primary bg-primary-soft text-primary-text')} onClick={aoAlternarComparacao}>Comparar</Button>
        )}
      </div>
      <p role="status" aria-live="polite" className={avisoComparacao ? 'mt-2 text-xs font-medium text-warning' : 'sr-only'}>{avisoComparacao}</p>
    </article>
  );
}
