import type { Metadata } from 'next';
import { editarAvaliacao } from '@/app/(cliente)/avaliacoes/actions';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { ListaAvaliacoesCliente } from '@/components/avaliacoes/ListaAvaliacoesCliente';
import { listarMinhasAvaliacoes, mapearSlugsProdutos } from '@/lib/avaliacoes';
import { exigirPapel } from '@/lib/dal';

export const metadata: Metadata = { title: 'Minhas Avaliações — Volt Eletrônicos', description: 'Consulte e edite suas avaliações de produtos recebidos.' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const parsePagina = (v: string | undefined) => { const n = v && /^\d+$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };

export default async function MinhasAvaliacoesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('CLIENTE', { retorno: '/avaliacoes' });
  const lista = await listarMinhasAvaliacoes({ page: parsePagina(primeiro((await searchParams).page)), retorno: '/avaliacoes' });
  const slugs = await mapearSlugsProdutos(lista.itens.map((a) => a.produtoId));
  return (<><CabecalhoVitrine rotaAtiva="conta" clienteLogado /><main id="conteudo" className="mx-auto max-w-4xl space-y-5 px-3 py-6 sm:px-4"><header><h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">Minhas Avaliações</h1><p className="mt-1 text-sm text-muted-foreground">Veja as notas e opiniões publicadas sobre produtos de pedidos entregues.</p></header><ListaAvaliacoesCliente avaliacoes={lista.itens} slugsPorProdutoId={slugs} paginaAtual={lista.page} totalItens={lista.total} itensPorPagina={lista.size} aoEditar={editarAvaliacao} /></main></>);
}
