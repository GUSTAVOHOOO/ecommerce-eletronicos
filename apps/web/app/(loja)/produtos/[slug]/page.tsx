import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ShieldCheck, Star } from 'lucide-react';
import { z } from 'zod';
import { alternarListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { BotaoDesejosCard } from '@/components/AcoesCardProduto';
import { AvaliacoesProduto, type AvaliacaoPublicaItem } from '@/components/AvaliacoesProduto';
import { BotaoAdicionarCarrinho } from '@/components/carrinho/BotaoAdicionarCarrinho';
import { BotaoCompararProduto } from '@/components/BotaoCompararProduto';
import { CalculadoraFreteCep } from '@/components/CalculadoraFreteCep';
import { EspecificacoesProduto } from '@/components/EspecificacoesProduto';
import { GaleriaProduto } from '@/components/GaleriaProduto';
import { TabelaParcelas } from '@/components/TabelaParcelas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { requisitarApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { idsNaListaDesejos } from '@/lib/lista-desejos';
import { tratarErroDeLeitura } from '@/lib/tratar-erro';

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> };
const SLUG_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_VALIDO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGINA_AVALIACOES_SCHEMA = z.coerce.number().int().min(1).catch(1);
const TAMANHO_AVALIACOES = 5;
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const carregarProduto = cache(async (slug: string) =>
  (await requisitarApi({ metodo: 'get', caminho: '/produtos/{slug}', parametrosCaminho: { slug }, next: { revalidate: 60, tags: ['catalogo', `produto:${slug}`] } })).dados);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params; // [ROTA-10]
  if (!SLUG_VALIDO.test(slug) || slug.length > 220) return { title: 'Produto indisponível' };
  try { const p = await carregarProduto(slug); return { title: p.nome, description: p.descricao.slice(0, 160) }; }
  catch (erro) { return { title: ehApiError(erro) && erro.status === 404 ? 'Produto indisponível' : 'Produto' }; }
}

export default async function PaginaProduto({ params, searchParams }: Props) {
  const [{ slug }, bruto] = await Promise.all([params, searchParams ?? Promise.resolve<Record<string, string | string[] | undefined>>({})]); // [ROTA-10]
  if (!SLUG_VALIDO.test(slug) || slug.length > 220) notFound(); // [ROTA-11] [ROTA-12]
  const rawPag = bruto.paginaAvaliacoes;
  const paginaAvaliacoes = PAGINA_AVALIACOES_SCHEMA.parse(Array.isArray(rawPag) ? rawPag[0] : rawPag); // [PROD-06]
  let produto;
  try { produto = await carregarProduto(slug); } catch (erro) { tratarErroDeLeitura(erro, `/produtos/${slug}`); }
  let avaliacoes: { itens: AvaliacaoPublicaItem[]; page: number; size: number; total: number } = { itens: [], page: paginaAvaliacoes, size: TAMANHO_AVALIACOES, total: 0 };
  if (UUID_VALIDO.test(produto.id)) {
    try { avaliacoes = (await requisitarApi({ metodo: 'get', caminho: '/produtos/{produtoId}/avaliacoes', parametrosCaminho: { produtoId: produto.id }, consulta: { page: paginaAvaliacoes, size: TAMANHO_AVALIACOES }, next: { revalidate: 60, tags: [`avaliacoes:${produto.id}`] } })).dados; } catch { /* mantém PDP resiliente se avaliações falharem */ }
  }
  const idsDesejos = await idsNaListaDesejos();
  const disponivel = produto.emEstoque && produto.estoqueDisponivel > 0;
  const esgotado = produto.estoqueDisponivel === 0;
  const emPromocao = produto.promocaoVigente !== null && produto.precoOriginalCentavos > produto.precoAtualCentavos;
  const descontoPct = emPromocao ? Math.round(((produto.precoOriginalCentavos - produto.precoAtualCentavos) / produto.precoOriginalCentavos) * 100) : 0;
  const maxQtd = Math.min(produto.maxUnidadesPorPedido, produto.estoqueDisponivel);
  const badgeEstoque = disponivel
    ? produto.estoqueDisponivel <= 5 ? { variant: 'warning' as const, texto: `Últimas ${produto.estoqueDisponivel} unidades` } : { variant: 'success' as const, texto: `Em Estoque · ${produto.estoqueDisponivel} unidades` }
    : { variant: 'destructive' as const, texto: esgotado ? 'Esgotado' : 'Produto indisponível' };
  return (
    <div className="space-y-6">
      <nav aria-label="Trilha de navegação"><ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground"><li><Link href="/" className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted hover:text-foreground">Início</Link></li><li aria-hidden="true">/</li><li><Link href={`/categorias/${produto.categoriaSlug}`} className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted hover:text-foreground">{produto.categoriaNome}</Link></li><li aria-hidden="true">/</li><li><Link href={`/categorias/${produto.subcategoriaSlug}`} className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted hover:text-foreground">{produto.subcategoriaNome}</Link></li><li aria-hidden="true">/</li><li aria-current="page" className="px-2 font-semibold text-foreground">{produto.nome}</li></ol></nav>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-6"><GaleriaProduto produtoNome={produto.nome} imagens={produto.imagens} /></div>
        <section aria-label="Detalhes comerciais do Produto" className="min-w-0 rounded-xl bg-card p-5 shadow-hairline lg:col-span-6">
          <p className="text-xs font-medium text-muted-foreground">Marca: <strong className="font-semibold text-foreground">{produto.marca}</strong></p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{produto.nome}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-3"><p className="flex items-center gap-1 text-sm text-muted-foreground"><Star aria-hidden="true" className="size-4 fill-current text-warning-strong" strokeWidth={1.75} />{produto.notaMedia !== null && produto.totalAvaliacoes > 0 ? <span className="num font-semibold text-foreground">{produto.notaMedia.toFixed(1).replace('.', ',')} <span className="font-normal text-muted-foreground">({produto.totalAvaliacoes} Avaliações)</span></span> : <span>Sem Avaliações</span>}</p><Badge variant={badgeEstoque.variant}>{badgeEstoque.texto}</Badge></div>
          <div className="mt-4 rounded-xl bg-background p-4">
            {emPromocao && produto.promocaoVigente && <div className="mb-2 flex flex-wrap items-center gap-2"><Badge variant="default">-{descontoPct}% Promoção</Badge><span className="num text-xs text-muted-foreground">Válida de {DATA_BR.format(new Date(produto.promocaoVigente.inicioEm))} até {DATA_BR.format(new Date(produto.promocaoVigente.fimEm))}</span></div>}
            {emPromocao && <p className="num text-sm text-muted-foreground line-through"><span className="sr-only">De </span>{BRL.format(produto.precoOriginalCentavos / 100)}</p>}
            <p className="num text-3xl font-bold tracking-tight text-foreground">{BRL.format(produto.precoAtualCentavos / 100)}</p>
            <p className="text-sm font-medium text-muted-foreground">à vista no PIX, boleto ou cartão de crédito</p>
            <TabelaParcelas precoAtualCentavos={produto.precoAtualCentavos} opcoes={produto.opcoesParcelamento} />
          </div>
          <div className="mt-5 space-y-3">{disponivel ? <><p className="num text-xs text-muted-foreground">Máximo de {maxQtd} {maxQtd === 1 ? 'unidade' : 'unidades'} por Pedido.</p><BotaoAdicionarCarrinho produtoId={produto.id} /></> : <div role="status" className="rounded-xl border border-border-strong bg-background p-4"><p className="text-sm font-semibold text-foreground">{esgotado ? 'Produto esgotado no momento.' : 'Produto indisponível para venda no momento.'}</p><Button type="button" className="mt-3 w-full" disabled>{esgotado ? 'Esgotado' : 'Produto indisponível'}</Button><Link href="/busca" className="tap mt-2 inline-flex w-full items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium hover:bg-muted">Ver produtos em Estoque</Link></div>}</div>
          <div className="mt-4 flex flex-wrap items-start gap-2 border-t border-border pt-4">
            <BotaoDesejosCard produtoId={produto.id} produtoNome={produto.nome} naListaDesejos={idsDesejos.has(produto.id)} variante="rotulo" acaoAlternarDesejos={alternarListaDesejos} />
            <BotaoCompararProduto item={{ id: produto.id, nome: produto.nome, slug: produto.slug, categoriaId: produto.categoriaId, categoriaNome: produto.categoriaNome }} />
          </div>
          <CalculadoraFreteCep produtoId={produto.id} pesoGramas={produto.pesoGramas} />
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4 text-xs text-muted-foreground"><ShieldCheck aria-hidden="true" className="size-4 text-success" strokeWidth={1.75} /><span>Garantia legal: <strong className="text-foreground">{produto.garantiaLegalDias} dias</strong> (CDC art. 26, II)</span>{produto.garantiaContratualMeses !== null && <span>· Garantia contratual: <strong className="text-foreground">{produto.garantiaContratualMeses} {produto.garantiaContratualMeses === 1 ? 'mês' : 'meses'}</strong> (fabricante)</span>}</div>
        </section>
      </div>
      <section aria-labelledby="titulo-descricao" className="rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-descricao" className="text-lg font-semibold text-foreground">Descrição do Produto</h2><p className="mt-2 text-sm text-muted-foreground">{produto.descricao}</p></section>
      <EspecificacoesProduto produtoNome={produto.nome} especificacoes={produto.especificacoes} />
      <AvaliacoesProduto slug={produto.slug} notaMedia={produto.notaMedia} totalAvaliacoes={produto.totalAvaliacoes} avaliacoes={avaliacoes.itens} paginaAtual={avaliacoes.page} itensPorPagina={avaliacoes.size} totalPaginado={avaliacoes.total} />
    </div>
  );
}
