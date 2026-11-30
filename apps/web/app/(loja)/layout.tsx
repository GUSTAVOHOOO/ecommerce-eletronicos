import { cache } from 'react';
import Link from 'next/link';
import type { CategoriaNavegacao } from '@/components/BarraBusca';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { BarraComparacaoSlot } from '@/components/BarraComparacaoSlot';
import { requisitarApi } from '@/lib/api';

const carregarCategoriasPublicas = cache(async (): Promise<CategoriaNavegacao[]> => {
  try {
    const { dados } = await requisitarApi({
      metodo: 'get',
      caminho: '/categorias',
      next: { revalidate: 300, tags: ['categorias'] },
    });
    return Array.isArray(dados?.itens) ? dados.itens : [];
  } catch {
    return [];
  }
});

export default async function LayoutLoja({ children }: Readonly<{ children: React.ReactNode }>) {
  const categorias = await carregarCategoriasPublicas();

  return (
    <div className="flex min-h-dvh flex-col">
      <CabecalhoVitrine categorias={categorias} />
      <main id="conteudo" className="mx-auto w-full max-w-7xl flex-1 px-3 py-6 sm:px-4 sm:py-8">
        {children}
      </main>
      <BarraComparacaoSlot />
      <footer className="mt-12 border-t border-border bg-card">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm md:grid-cols-3">
          <div>
            <p className="font-semibold text-foreground">Volt Eletrônicos Ltda.</p>
            <p className="mt-1 text-muted-foreground">CNPJ <span className="code">12.345.678/0001-99</span></p>
            <p className="mt-1 text-muted-foreground">Contato: <span className="code">atendimento@volteletronicos.exemplo</span></p>
          </div>
          <div>
            <h2 className="font-semibold text-foreground">Direitos e garantias</h2>
            <p className="mt-1 text-muted-foreground">
              Garantia legal de 90 dias (CDC art. 26, II), arrependimento em 7 dias corridos e estorno antes do envio.
            </p>
          </div>
          <nav aria-label="Links do rodapé" className="flex flex-col gap-2">
            <h2 className="font-semibold text-foreground">Atalhos</h2>
            <Link href="/busca" className="tap inline-flex items-center rounded-lg px-2 text-muted-foreground hover:bg-muted hover:text-foreground">Buscar no catálogo</Link>
            <Link href="/comparar" prefetch={false} className="tap inline-flex items-center rounded-lg px-2 text-muted-foreground hover:bg-muted hover:text-foreground">Comparar produtos</Link>
          </nav>
        </div>
        <div className="border-t border-border px-4 py-4 text-center text-xs text-muted-foreground">
          Volt Eletrônicos · pt-BR · BRL · America/Sao_Paulo
        </div>
      </footer>
    </div>
  );
}
