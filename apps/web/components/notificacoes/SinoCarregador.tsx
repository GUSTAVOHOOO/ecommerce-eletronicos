'use client';
// [UC-COM-08] Carregador sob demanda da ilha SSE do sino (mantém JS de visitante mínimo).
import { lazy, Suspense, type ReactNode } from 'react';
import type { SinoAoVivoProps } from '@/components/notificacoes/SinoAoVivo';

const Sino = lazy(() => import('./SinoAoVivo'));
export function SinoCarregador(p: SinoAoVivoProps & { readonly fallback: ReactNode }) {
  return <Suspense fallback={p.fallback}><Sino {...p} /></Suspense>;
}
