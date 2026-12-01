'use client';
// [UC-COM-08] Carregador sob demanda da ilha SSE do sino (mantém JS de visitante em ~0 B).
import { lazy, Suspense, type ReactNode } from 'react';
import type { SinoAoVivoProps } from '@/components/notificacoes/SinoAoVivo';

const SinoAoVivoLazy = lazy(() => import('./SinoAoVivo').then((m) => ({ default: m.SinoAoVivo })));
export function SinoCarregador({ fallback, ...props }: SinoAoVivoProps & { readonly fallback: ReactNode }) {
  return <Suspense fallback={fallback}><SinoAoVivoLazy {...props} /></Suspense>;
}
