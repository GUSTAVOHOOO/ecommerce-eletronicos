'use client';
// [UC-CAR-02] [RN-CAR-06] [RN-CAR-07] [D-34] Grade interativa da Lista de Desejos.
import { useState } from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { moverParaCarrinho, removerDaListaDesejos, type EstadoMovimentoDesejo, type ResultadoAcaoListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { CardProduto, type CardProdutoProps } from '@/components/CardProduto';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import type { ItemListaDesejosSaida } from '@/lib/lista-desejos';

export interface GradeListaDesejosProps {
  itens: readonly ItemListaDesejosSaida[]; page: number; size: number; total: number;
  aoRemover?: (produtoId: string) => Promise<ResultadoAcaoListaDesejos>;
  aoMoverParaCarrinho?: (produtoId: string, estado?: EstadoMovimentoDesejo) => Promise<ResultadoAcaoListaDesejos>;
}
const LIMITE_LISTA_DESEJOS = 100;
const adaptarParaCard = (item: ItemListaDesejosSaida): CardProdutoProps['produto'] => ({
  id: item.produtoId, nome: item.produtoNome, slug: item.produtoSlug, marca: '', categoriaId: '',
  precoOriginalCentavos: item.precoAtualCentavos, precoAtualCentavos: item.precoAtualCentavos, emPromocao: false,
  emEstoque: item.emEstoque, produtoDesativado: item.produtoDesativado, notaMedia: null, totalAvaliacoes: 0,
  imagemPrincipalUrl: item.imagemPrincipalUrl, maxParcelasSemJuros: 12,
});

export function GradeListaDesejos({ itens, page, size, total, aoRemover = removerDaListaDesejos, aoMoverParaCarrinho = moverParaCarrinho }: GradeListaDesejosProps) {
  const [removidos, setRemovidos] = useState<ReadonlySet<string>>(() => new Set());
  const [ui, setUi] = useState<{ pendenteId?: string; aviso?: string; erro?: string }>({});
  const itensVisiveis = itens.filter((item) => !removidos.has(item.produtoId));
  const totalVisivel = Math.max(0, total - itens.filter((item) => removidos.has(item.produtoId)).length);

  const tratarRemover = async (item: ItemListaDesejosSaida) => {
    setUi({ pendenteId: item.produtoId });
    const res = await aoRemover(item.produtoId);
    if (!res.ok && !res.naoEncontrado) return setUi({ erro: res.erro });
    setRemovidos((atual) => new Set(atual).add(item.produtoId));
    setUi({ aviso: res.ok ? `"${item.produtoNome}" removido da Lista de Desejos.` : res.erro });
  };
  const tratarMover = async (item: ItemListaDesejosSaida) => {
    setUi({ pendenteId: item.produtoId });
    const res = await aoMoverParaCarrinho(item.produtoId, { produtoDesativado: item.produtoDesativado, emEstoque: item.emEstoque });
    if (!res.ok) return setUi({ erro: res.erro });
    setRemovidos((atual) => new Set(atual).add(item.produtoId));
    setUi({ aviso: `"${item.produtoNome}" movido para o Carrinho.` });
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div><h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">Lista de Desejos</h1><p className="mt-1 text-sm text-muted-foreground">Acompanhe os produtos salvos para comprar depois. A Lista de Desejos não reserva Estoque.</p></div>
        <p className="num text-sm font-medium text-muted-foreground">{totalVisivel} de {LIMITE_LISTA_DESEJOS}</p>
      </header>
      <p role="status" aria-live="polite" aria-atomic="true" className={ui.aviso ? 'rounded-lg border border-success bg-success-soft p-3 text-sm text-success' : 'sr-only'}>{ui.aviso ?? ''}</p>
      {ui.erro && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">{ui.erro}</p>}
      {itensVisiveis.length === 0 ? (
        <section className="rounded-xl bg-card p-8 text-center shadow-hairline">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-muted text-muted-foreground"><Heart aria-hidden="true" className="size-6" strokeWidth={1.75} /></div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">Sua Lista de Desejos está vazia</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Salve até {LIMITE_LISTA_DESEJOS} produtos da vitrine para acompanhar o preço e a disponibilidade quando quiser comprar.</p>
          <Link href="/" className="tap mt-5 inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover">Explorar vitrine</Link>
        </section>
      ) : (<><div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{itensVisiveis.map((item) => <CardProduto key={item.id} produto={adaptarParaCard(item)} variante="listaDesejos" naListaDesejos carregandoAcao={ui.pendenteId === item.produtoId} onAdicionarCarrinho={() => void tratarMover(item)} onAlternarListaDesejos={() => void tratarRemover(item)} />)}</div><PaginacaoExplicita paginaAtual={page} totalItens={totalVisivel} itensPorPagina={size} caminhoBase="/lista-desejos" rotulo={{ singular: 'produto', plural: 'produtos' }} /></>)}
    </div>
  );
}
