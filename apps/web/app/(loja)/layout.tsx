import { cache } from 'react';
import type { CategoriaNavegacao } from '@/components/BarraBusca';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { BarraComparacaoSlot } from '@/components/BarraComparacaoSlot';
import { RodapeInstitucional } from '@/components/RodapeInstitucional';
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
      <RodapeInstitucional />
    </div>
  );
}
