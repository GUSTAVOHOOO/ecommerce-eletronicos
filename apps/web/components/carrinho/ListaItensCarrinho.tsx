// [UC-CAR-01] [RN-CAR-01] [RN-CAR-02] [D-25] Lista de itens do Carrinho com preço vigente e status.
import Image from 'next/image';
import Link from 'next/link';
import { ImageOff } from 'lucide-react';
import { QuantidadeItem } from '@/components/carrinho/QuantidadeItem';
import { Badge } from '@/components/ui/badge';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { ItemCarrinhoSaida } from '@/lib/schemas/carrinho';
import { cn } from '@/lib/utils';

export function ListaItensCarrinho({ itens }: Readonly<{ itens: ItemCarrinhoSaida[] }>) {
  return (
    <ul aria-label="Produtos no Carrinho" className="space-y-3">
      {itens.map((item) => {
        const href = `/produtos/${encodeURIComponent(item.produtoSlug)}`;
        return (
          <li key={item.produtoId} className="flex flex-col gap-4 rounded-xl bg-card p-4 shadow-hairline sm:flex-row">
            <Link href={href} aria-label={`Ver Produto ${item.produtoNome}`} className="tap grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted hover:border-border-strong">
              {item.imagemPrincipalUrl
                ? <Image src={item.imagemPrincipalUrl} alt={item.produtoNome} width={96} height={96} className={cn('h-full w-full object-contain p-1.5', item.produtoDesativado && 'opacity-60')} />
                : <span className="flex flex-col items-center text-muted-foreground"><ImageOff aria-hidden="true" className="size-5" strokeWidth={1.75} /><span className="sr-only">Imagem indisponível</span></span>}
            </Link>
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold leading-snug text-foreground"><Link href={href} className="hover:text-primary-text hover:underline">{item.produtoNome}</Link></h2>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {item.produtoDesativado ? <Badge variant="destructive">Produto indisponível</Badge> : item.estoqueInsuficiente ? <Badge variant="warning">Apenas {item.estoqueDisponivel} em Estoque</Badge> : <Badge variant="success">Em Estoque</Badge>}
                    {item.precoAlterado && !item.produtoDesativado && <Badge variant="warning">Preço atualizado</Badge>}
                  </div>
                </div>
                <div className="sm:text-right">
                  {item.precoAlterado && !item.produtoDesativado && <p className="num text-xs text-muted-foreground line-through"><span className="sr-only">Preço anterior: </span>{formatarCentavosBrl(item.precoAnteriorCentavos)}</p>}
                  <p className="num text-lg font-semibold text-foreground">{item.produtoDesativado ? 'Não incluído' : formatarCentavosBrl(item.subtotalCentavos)}</p>
                  <p className="num text-xs text-muted-foreground">{formatarCentavosBrl(item.precoAtualCentavos)} / unid.</p>
                </div>
              </div>
              <QuantidadeItem produtoId={item.produtoId} produtoNome={item.produtoNome} quantidade={item.quantidade} estoqueDisponivel={item.estoqueDisponivel} produtoDesativado={item.produtoDesativado} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
