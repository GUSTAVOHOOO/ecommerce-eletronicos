import type { Metadata } from 'next';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { normalizarStatusPedido } from '@/components/pedido/BadgeStatusPedido';
import { ListaPedidos } from '@/components/pedido/ListaPedidos';
import { exigirPapel } from '@/lib/dal';
import { listarMeusPedidos } from '@/lib/pedidos';

export const metadata: Metadata = { title: 'Meus Pedidos — Volt Eletrônicos', description: 'Acompanhe o status, pagamento e histórico dos seus pedidos.' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const parsePagina = (v: string | undefined) => { const n = v && /^\d+$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };

export default async function MeusPedidosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('CLIENTE', { retorno: '/pedidos' });
  const bruto = await searchParams;
  const statusAtivo = normalizarStatusPedido(primeiro(bruto.status));
  const lista = await listarMeusPedidos({ status: statusAtivo, page: parsePagina(primeiro(bruto.page)), retorno: '/pedidos' });
  return (
    <>
      <CabecalhoVitrine clienteLogado />
      <main id="conteudo" className="mx-auto max-w-5xl space-y-5 px-3 py-6 sm:px-4">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">Meus Pedidos</h1>
          <p className="mt-1 text-sm text-muted-foreground">Acompanhe o Status do Pedido, pagamento e histórico das suas compras.</p>
        </header>
        <ListaPedidos pedidos={lista.itens} statusAtivo={statusAtivo} paginaAtual={lista.page} totalItens={lista.total} itensPorPagina={lista.size} />
      </main>
    </>
  );
}
