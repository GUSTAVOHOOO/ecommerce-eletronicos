import Link from 'next/link';
import Image from 'next/image';
import { SelecionarComparacao } from '@/components/SelecionarComparacao';
import type { Produto } from '@/lib/catalogo-listagem';
const moeda = (valor: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor / 100);
export function CardProdutoVitrine({ produto: p }: { produto: Produto }) {
  return (
    <article className="flex h-full min-w-0 flex-col rounded-xl bg-card p-4 shadow-hairline">
      <Link href={`/produtos/${encodeURIComponent(p.slug)}`} className="block rounded-lg">
        <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-muted">
          {p.imagemPrincipalUrl ? (
            <Image
              src={p.imagemPrincipalUrl}
              alt={p.nome}
              width={400}
              height={400}
              className="h-full w-full object-contain"
            />
          ) : (
            <span className="text-sm text-muted-foreground">Imagem indisponível</span>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {p.marca} · {p.categoriaNome}
        </p>
        <h3 className="mt-1 font-semibold">{p.nome}</h3>
      </Link>
      <p className="mt-2 text-sm text-muted-foreground">
        {p.notaMedia === null
          ? 'Sem Avaliações'
          : `★ ${p.notaMedia.toLocaleString('pt-BR')} (${p.totalAvaliacoes} Avaliações)`}
      </p>
      <div className="mt-auto pt-3">
        {p.emPromocao && p.precoOriginalCentavos > p.precoAtualCentavos && (
          <p className="num text-sm text-muted-foreground line-through">
            {moeda(p.precoOriginalCentavos)}
          </p>
        )}
        <p className="num text-xl font-bold">{moeda(p.precoAtualCentavos)}</p>
        <p className="text-sm text-muted-foreground">à vista</p>
        <p
          className={`mt-2 text-sm font-medium ${p.emEstoque ? 'text-success' : 'text-destructive'}`}
        >
          {p.emEstoque ? 'Em Estoque' : 'Sem Estoque'}
        </p>
      </div>
      <div className="mt-3">
        <SelecionarComparacao produtoId={p.id} categoriaId={p.categoriaId} nome={p.nome} />
      </div>
    </article>
  );
}
