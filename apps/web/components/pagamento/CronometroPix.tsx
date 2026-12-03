'use client';
import { useEffect, useRef, useState } from 'react';
const restanteSeg = (expiraMs: number, agoraMs: number) => (Number.isFinite(expiraMs) && Number.isFinite(agoraMs) ? Math.max(0, Math.floor((expiraMs - agoraMs) / 1000)) : 0);
const formatarMmSs = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
export function CronometroPix({ expiraEm, agoraServidor, onExpirar }: { expiraEm: string; agoraServidor: string; onExpirar?: () => void }) {
  const expiraMs = Date.parse(expiraEm), servidorMs = Date.parse(agoraServidor);
  const [restante, setRestante] = useState(() => restanteSeg(expiraMs, servidorMs));
  const onExpirarRef = useRef(onExpirar);
  useEffect(() => { onExpirarRef.current = onExpirar; }, [onExpirar]);
  useEffect(() => {
    if (restanteSeg(expiraMs, servidorMs) <= 0) { onExpirarRef.current?.(); return; }
    // [RNF-INT-11] Deslocamento calculado uma vez para erro <= 1 s com relógio local adiantado.
    const deslocamentoMs = servidorMs - Date.now();
    let encerrado = false;
    const id = setInterval(() => {
      const proximo = restanteSeg(expiraMs, Date.now() + deslocamentoMs);
      setRestante(proximo);
      if (proximo <= 0 && !encerrado) { encerrado = true; clearInterval(id); onExpirarRef.current?.(); }
    }, 1000);
    return () => clearInterval(id);
  }, [expiraMs, servidorMs]);
  return <div data-expires-at={expiraEm} data-server-now={agoraServidor} className="inline-flex items-center gap-2 rounded-lg border border-warning-strong bg-warning-soft px-3 py-1.5"><span className="text-xs font-medium text-warning">Prazo restante:</span><span aria-live="off" className="num text-base font-bold text-warning">{formatarMmSs(restante)}</span></div>;
}
