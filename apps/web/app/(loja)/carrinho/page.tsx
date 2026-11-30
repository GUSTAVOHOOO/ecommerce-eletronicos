// [UC-CAR-01] [RN-FRT-04] [D-25] [RNF-INT-09] Tela /carrinho (Server Component, sem loading.tsx).
import type { Metadata } from 'next';
import Link from 'next/link';
import { ShoppingCart } from 'lucide-react';
import { AvisosCarrinho } from '@/components/carrinho/AvisosCarrinho';
import { BarraFreteGratis } from '@/components/carrinho/BarraFreteGratis';
import { ListaItensCarrinho } from '@/components/carrinho/ListaItensCarrinho';
import { ResumoCarrinho } from '@/components/carrinho/ResumoCarrinho';
import { obterCarrinho } from '@/lib/carrinho';

export const metadata: Metadata = { title: 'Carrinho', description: 'Revise seus Produtos, quantidades e valores estimados antes de finalizar a compra.' };

export default async function PaginaCarrinho() {
  const carrinho = await obterCarrinho({ retorno: '/carrinho' });
  const totalUnidades = carrinho.itens.reduce((acc, i) => acc + i.quantidade, 0);
  const subLiq = Math.max(0, carrinho.subtotalCentavos - carrinho.descontoCupomCentavos);
  return (
    <div className="space-y-4">
      <nav aria-label="Trilha de navegação"><ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground"><li><Link href="/" className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted hover:text-foreground">Início</Link></li><li aria-hidden="true">/</li><li aria-current="page" className="px-2 font-medium text-foreground">Carrinho</li></ol></nav>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">Seu Carrinho</h1>
        {carrinho.itens.length > 0 && <p className="num text-sm text-muted-foreground">{totalUnidades} {totalUnidades === 1 ? 'unidade' : 'unidades'} · {carrinho.itens.length} {carrinho.itens.length === 1 ? 'Produto' : 'Produtos'}</p>}
      </div>
      <AvisosCarrinho avisos={carrinho.avisos} />
      {carrinho.itens.length === 0 ? (
        <section aria-label="Carrinho vazio" className="rounded-xl bg-card p-8 text-center shadow-hairline">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-muted text-muted-foreground"><ShoppingCart aria-hidden="true" className="size-8" strokeWidth={1.75} /></div>
          <h2 className="mt-4 text-xl font-semibold text-foreground">Seu Carrinho está vazio</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Adicione Produtos do catálogo para acompanhar os valores vigentes e finalizar seu Pedido.</p>
          <div className="mt-6 flex justify-center"><Link href="/" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-[background-color,transform] duration-[120ms] ease-snappy hover:bg-primary-hover active:scale-[0.98]">Explorar vitrine</Link></div>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 lg:col-span-8">
            <BarraFreteGratis subtotalComDescontoCentavos={subLiq} faltaParaFreteGratisCentavos={carrinho.freteSimulado?.faltaParaFreteGratisCentavos} />
            <ListaItensCarrinho itens={carrinho.itens} />
            <p className="rounded-xl bg-card p-4 text-sm text-muted-foreground shadow-hairline">O Carrinho não faz Reserva de Estoque. O Estoque é reservado somente ao confirmar o Pedido na etapa de Revisão do checkout.</p>
          </div>
          <div className="min-w-0 lg:col-span-4"><ResumoCarrinho carrinho={carrinho} /></div>
        </div>
      )}
    </div>
  );
}
