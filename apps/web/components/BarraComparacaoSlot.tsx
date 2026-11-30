'use client';

import { Suspense, lazy } from 'react';
import { useComparador } from '@/lib/comparador-store';

const BarraComparacaoDinamica = lazy(() =>
  import('@/components/BarraComparacao').then((mod) => ({ default: mod.BarraComparacao })),
);

export function BarraComparacaoSlot() {
  const { itens, feedback, naPaginaComparar } = useComparador();
  if (naPaginaComparar || (itens.length === 0 && !feedback)) return null;
  return <Suspense fallback={null}><BarraComparacaoDinamica /></Suspense>;
}
