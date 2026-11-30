'use client';
import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ImageOff, Scale, Star, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LIMITE_COMPARACAO, MINIMO_COMPARACAO, definirNaPaginaComparar, dispensarFeedbackComparacao, iniciarNovaComparacao, limparComparador, montarUrlComparar, removerDoComparador, removerIndisponiveisComparador, useComparador } from '@/lib/comparador-store';
import { cn } from '@/lib/utils';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = (c: number) => BRL.format(c / 100);
const nota = (p: ProdutoComparavel) => (p.notaMedia !== null && p.totalAvaliacoes > 0 ? `${p.notaMedia.toFixed(1).replace('.', ',')} (${p.totalAvaliacoes})` : 'Sem Avaliações');
const parcelas = (p: ProdutoComparavel) => { const m = Math.min(12, p.maxParcelasSemJuros, Math.floor(p.precoAtualCentavos / 5000)); return m >= 2 ? `até ${m}x de ${brl(Math.floor(p.precoAtualCentavos / m))} sem juros` : 'À vista'; };
const garantia = (p: ProdutoComparavel) => `${p.garantiaLegalDias} dias (legal)${p.garantiaContratualMeses ? ` + ${p.garantiaContratualMeses} meses (contratual)` : ''}`;

export interface ProdutoComparavel { id: string; nome: string; slug: string; marca: string; precoAtualCentavos: number; precoOriginalCentavos: number; emPromocao: boolean; emEstoque: boolean; notaMedia: number | null; totalAvaliacoes: number; maxParcelasSemJuros: number; garantiaLegalDias: number; garantiaContratualMeses: number | null; imagemPrincipalUrl: string | null; especificacoes: ReadonlyArray<{ nome: string; valor: string; ordem: number }> }
export interface TabelaComparativaProps { categoriaNome: string; produtos: readonly ProdutoComparavel[]; indisponiveis?: readonly string[]; erroMensagem?: string | null; idsUrl?: readonly string[] }

export function TabelaComparativa({ categoriaNome, produtos, indisponiveis = [], erroMensagem = null, idsUrl = [] }: TabelaComparativaProps) {
  const router = useRouter();
  const { itens: itensStore } = useComparador();
  const [soDiferencas, setSoDiferencas] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  useEffect(() => { definirNaPaginaComparar(true); return () => definirNaPaginaComparar(false); }, []);
  useEffect(() => { if (indisponiveis.length > 0) removerIndisponiveisComparador(indisponiveis); }, [indisponiveis]);
  useEffect(() => { if (idsUrl.length === 0 && produtos.length === 0 && !erroMensagem && itensStore.length >= MINIMO_COMPARACAO) router.replace(montarUrlComparar(itensStore.map((i) => i.id))); }, [erroMensagem, idsUrl.length, itensStore, produtos.length, router]);

  const aoRemover = (id: string, nome: string) => { removerDoComparador(id); setAnuncio(`${nome} removido da comparação.`); router.replace(montarUrlComparar(produtos.filter((p) => p.id !== id).map((p) => p.id))); };
  const aoLimpar = () => { limparComparador(); setAnuncio('Comparação limpa.'); router.replace('/comparar'); };
  const specs = Array.from(new Map(produtos.flatMap((p) => p.especificacoes).toSorted((a, b) => a.ordem - b.ordem).map((e) => [e.nome, e.nome])).values());
  const linhas = [
    { chave: 'preco', rotulo: 'Preço à vista', valores: produtos.map((p) => brl(p.precoAtualCentavos)), num: true },
    { chave: 'parcelas', rotulo: 'Parcelamento', valores: produtos.map(parcelas), num: true },
    { chave: 'avaliacao', rotulo: 'Avaliação', valores: produtos.map(nota), num: true },
    { chave: 'estoque', rotulo: 'Disponibilidade', valores: produtos.map((p) => (p.emEstoque ? 'Em Estoque' : 'Esgotado')), num: false },
    { chave: 'garantia', rotulo: 'Garantia', valores: produtos.map(garantia), num: false },
    ...specs.map((nome) => ({ chave: `s-${nome}`, rotulo: nome, valores: produtos.map((p) => p.especificacoes.find((s) => s.nome === nome)?.valor ?? 'Não informado'), num: false })),
  ].map((l) => ({ ...l, diferente: new Set(l.valores).size > 1 }));
  const visiveis = soDiferencas ? linhas.filter((l) => l.diferente) : linhas;
  const primeiro = itensStore[0];

  return (
    <div className="space-y-4">
      <div role="status" aria-live="polite" className="sr-only">{anuncio}</div>
      <section aria-labelledby="titulo-comparar" className="flex flex-col gap-4 rounded-xl bg-card p-4 shadow-hairline sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 id="titulo-comparar" className="text-2xl font-semibold tracking-tight text-foreground">Comparar Produtos lado a lado</h1>
          {produtos.length > 0 && <p className="mt-1 text-sm text-muted-foreground">Comparando <span className="num font-semibold text-foreground">{produtos.length}</span> de <span className="num">{LIMITE_COMPARACAO}</span> Produtos{categoriaNome ? <> · Categoria: <strong className="text-foreground">{categoriaNome}</strong></> : null}</p>}
        </div>
        {produtos.length >= MINIMO_COMPARACAO && <div className="flex flex-wrap items-center gap-2"><label className="tap inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-background px-3 text-sm font-medium hover:bg-muted"><input type="checkbox" checked={soDiferencas} onChange={(e) => { setSoDiferencas(e.target.checked); setAnuncio(e.target.checked ? 'Exibindo apenas Especificações com diferenças.' : 'Exibindo todas as Especificações.'); }} className="size-4 accent-primary" /><span>Mostrar apenas diferenças</span></label><Button type="button" variant="outline" onClick={aoLimpar}>Limpar comparação</Button></div>}
      </section>
      {erroMensagem && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive-soft p-4 text-sm text-destructive"><p className="font-medium">{erroMensagem}</p><Button type="button" variant="outline" onClick={aoLimpar}>Limpar seleção</Button></div>}
      {indisponiveis.length > 0 && <div role="status" className="rounded-xl border border-warning-strong bg-warning-soft p-4 text-sm text-warning">{indisponiveis.length === 1 ? '1 Produto Desativado foi removido automaticamente da comparação.' : `${indisponiveis.length} Produtos Desativados foram removidos automaticamente da comparação.`}</div>}
      {produtos.length < MINIMO_COMPARACAO && !erroMensagem ? (
        <section className="flex flex-col items-center rounded-xl bg-card p-6 text-center shadow-hairline sm:p-8">
          <Scale aria-hidden="true" className="size-6 text-muted-foreground" strokeWidth={1.75} />
          <h2 className="mt-3 text-base font-semibold text-foreground">Selecione de 2 a 4 Produtos da mesma Categoria</h2>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">{itensStore.length === 1 && primeiro ? `Você selecionou "${primeiro.nome}". Escolha mais 1 a 3 Produtos da mesma Categoria para comparar lado a lado.` : 'Marque "Comparar" nos cards da vitrine para ver preços, disponibilidade, avaliações e especificações lado a lado.'}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2"><Link href="/" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Explorar Catálogo</Link>{itensStore.length > 0 && <Button type="button" variant="outline" onClick={aoLimpar}>Limpar seleção</Button>}</div>
        </section>
      ) : produtos.length >= MINIMO_COMPARACAO ? (
        <div role="region" aria-label="Comparação de Produtos" tabIndex={0} className="overflow-x-auto rounded-xl bg-card shadow-hairline">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <caption className="sr-only">Comparação de Produtos na categoria {categoriaNome || 'selecionada'}</caption>
            <thead className="sticky top-0 z-20 border-b border-border-strong bg-card shadow-hairline"><tr>
              <th scope="col" className="sticky left-0 z-30 min-w-36 bg-card p-3 align-bottom text-xs font-semibold uppercase tracking-wide text-muted-foreground">Especificação</th>
              {produtos.map((p) => (
                <th key={p.id} scope="col" className="min-w-44 border-l border-border bg-card p-3 align-top font-normal">
                  <div className="flex items-start justify-between gap-2"><div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-muted">{p.imagemPrincipalUrl ? <Image src={p.imagemPrincipalUrl} alt={`${p.nome} — ${p.marca}`} width={48} height={48} className="size-12 object-contain p-1" /> : <span className="grid size-12 place-items-center text-muted-foreground"><ImageOff aria-hidden="true" className="size-4" /></span>}</div><Button type="button" variant="outline" size="sm" aria-label={`Remover ${p.nome} da comparação`} onClick={() => aoRemover(p.id, p.nome)}>Remover</Button></div>
                  <p className="mt-2 text-xs text-muted-foreground">{p.marca}</p>
                  <Link href={`/produtos/${encodeURIComponent(p.slug)}`} className="tap mt-0.5 inline-flex items-center rounded-md text-sm font-semibold text-foreground hover:text-primary-text">{p.nome}</Link>
                  {p.emPromocao && p.precoOriginalCentavos > p.precoAtualCentavos && <p className="num text-xs text-muted-foreground line-through"><span className="sr-only">De </span>{brl(p.precoOriginalCentavos)}</p>}
                  <p className="num text-lg font-bold text-foreground">{brl(p.precoAtualCentavos)}</p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Star aria-hidden="true" className="size-3.5 fill-current text-warning-strong" /><span className="num">{nota(p)}</span></p>
                  <div className="mt-2"><Badge variant={p.emEstoque ? 'success' : 'destructive'}>{p.emEstoque ? 'Em Estoque' : 'Esgotado'}</Badge></div>
                </th>
              ))}
            </tr></thead>
            <tbody className="divide-y divide-border">{visiveis.length === 0 ? <tr><td colSpan={produtos.length + 1} className="p-6 text-center text-muted-foreground">Todas as Especificações listadas são idênticas.</td></tr> : visiveis.map((l) => <tr key={l.chave} className={cn(l.diferente ? 'bg-primary-soft/60' : 'bg-card')}><th scope="row" className={cn('sticky left-0 min-w-36 p-3 align-top font-semibold text-foreground', l.diferente ? 'bg-primary-soft' : 'bg-card')}><div>{l.rotulo}</div>{l.diferente && <Badge variant="default" className="mt-1">Diferente</Badge>}</th>{l.valores.map((v, i) => <td key={`${l.chave}-${produtos[i]?.id ?? i}`} className={cn('border-l border-border p-3 align-top', l.num && 'num', l.diferente ? 'font-medium text-foreground' : 'text-muted-foreground')}>{v}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

export function BarraComparacao() {
  const { itens, feedback, naPaginaComparar } = useComparador();
  if (naPaginaComparar || (itens.length === 0 && !feedback)) return null;
  const pendente = feedback?.tipo === 'categoria' ? feedback.pendente : undefined;
  return (
    <aside aria-label="Barra de comparação de Produtos" className="sticky bottom-0 z-30 border-t border-border bg-card/95 px-3 py-3 shadow-popover backdrop-blur sm:px-4"><div className="mx-auto flex max-w-7xl flex-col gap-2">
      {feedback && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-strong bg-warning-soft px-3 py-2 text-xs text-warning"><span className="font-medium">{feedback.mensagem}</span><div className="flex flex-wrap gap-2">{pendente && <Button type="button" size="sm" onClick={() => iniciarNovaComparacao(pendente)}>Iniciar nova comparação</Button>}<Button type="button" variant="outline" size="sm" onClick={dispensarFeedbackComparacao}>{pendente ? 'Manter atual' : 'Dispensar'}</Button></div></div>}
      {itens.length > 0 && <div className="flex flex-wrap items-center gap-2"><span className="num text-xs font-semibold text-muted-foreground">Comparar ({itens.length}/{LIMITE_COMPARACAO})</span><div className="flex flex-1 flex-wrap gap-2">{itens.map((item) => <span key={item.id} className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-background pl-3 pr-1 text-xs font-medium text-foreground"><span className="max-w-40 truncate">{item.nome}</span><button type="button" aria-label={`Remover ${item.nome} da seleção`} onClick={() => removerDoComparador(item.id)} className="tap inline-flex items-center justify-center rounded-md hover:bg-muted"><X aria-hidden="true" className="size-3.5" /></button></span>)}</div><div className="flex items-center gap-2"><Button type="button" variant="outline" size="sm" onClick={limparComparador}>Limpar</Button>{itens.length >= MINIMO_COMPARACAO ? <Link href={montarUrlComparar(itens.map((i) => i.id))} className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Comparar ({itens.length})</Link> : <Button type="button" disabled>Comparar ({itens.length})</Button>}</div></div>}
    </div></aside>
  );
}
