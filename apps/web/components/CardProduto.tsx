import Image from 'next/image';
import Link from 'next/link';
import { ImageOff, Star } from 'lucide-react';
import { AcoesCardProduto, BotaoDesejosCard, type AcaoAlternarDesejos } from '@/components/AcoesCardProduto';
import { Badge } from '@/components/ui/badge';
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
  acaoAlternarDesejos?: AcaoAlternarDesejos;
  onAlternarComparacao?: (produtoId: string) => void;
}

export function CardProduto({
  produto, variante = 'grade', naListaDesejos = false, selecionadoParaComparar = false,
  comparacaoBloqueada = false, carregandoAcao = false,
  onAdicionarCarrinho, onAlternarListaDesejos, acaoAlternarDesejos, onAlternarComparacao,
}: CardProdutoProps) {
  const disponivel = produto.emEstoque && !produto.produtoDesativado;
  const descontoPct = produto.emPromocao && produto.precoOriginalCentavos > produto.precoAtualCentavos
    ? Math.round(((produto.precoOriginalCentavos - produto.precoAtualCentavos) / produto.precoOriginalCentavos) * 100) : 0;
  const maxParcelas = Math.min(12, produto.maxParcelasSemJuros, Math.floor(produto.precoAtualCentavos / 5000));
  const valorParcela = maxParcelas >= 2 ? Math.floor(produto.precoAtualCentavos / maxParcelas) : 0;
  const rotuloIndisponivel = produto.produtoDesativado ? 'Indisponível' : 'Esgotado';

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
          <BotaoDesejosCard
            produtoId={produto.id}
            produtoNome={produto.nome}
            naListaDesejos={naListaDesejos}
            carregandoAcao={carregandoAcao}
            onAlternarListaDesejos={onAlternarListaDesejos}
            acaoAlternarDesejos={acaoAlternarDesejos}
          />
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
      <AcoesCardProduto
        item={{ id: produto.id, nome: produto.nome, slug: produto.slug, categoriaId: produto.categoriaId, categoriaNome: produto.categoriaNome }}
        variante={variante}
        disponivel={disponivel}
        selecionadoParaComparar={selecionadoParaComparar}
        comparacaoBloqueada={comparacaoBloqueada}
        carregandoAcao={carregandoAcao}
        onAdicionarCarrinho={onAdicionarCarrinho}
        onAlternarListaDesejos={onAlternarListaDesejos}
        onAlternarComparacao={onAlternarComparacao}
      />
    </article>
  );
}
