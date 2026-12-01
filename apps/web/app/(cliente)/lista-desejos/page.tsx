import type { Metadata } from 'next';
import { moverParaCarrinho, removerDaListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { GradeListaDesejos } from '@/components/lista-desejos/GradeListaDesejos';
import { exigirPapel } from '@/lib/dal';
import { listarListaDesejos } from '@/lib/lista-desejos';

export const metadata: Metadata = { title: 'Lista de Desejos — Volt Eletrônicos', description: 'Veja seus produtos salvos, disponibilidade e mova itens para o carrinho.' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const parsePagina = (v: string | undefined) => { const n = v && /^\d+$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };

export default async function ListaDesejosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('CLIENTE', { retorno: '/lista-desejos' });
  const lista = await listarListaDesejos({ page: parsePagina(primeiro((await searchParams).page)), retorno: '/lista-desejos' });
  return (<><CabecalhoVitrine clienteLogado /><main id="conteudo" className="mx-auto max-w-7xl px-3 py-6 sm:px-4"><GradeListaDesejos itens={lista.itens} page={lista.page} size={lista.size} total={lista.total} aoRemover={removerDaListaDesejos} aoMoverParaCarrinho={moverParaCarrinho} /></main></>);
}
