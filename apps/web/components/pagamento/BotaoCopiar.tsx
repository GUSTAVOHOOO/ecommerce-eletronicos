'use client';
import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
export function BotaoCopiar({ texto, rotulo = 'Copiar', mensagemCopiado = 'Código copiado' }: { texto: string; rotulo?: string; mensagemCopiado?: string }) {
  const [copiado, setCopiado] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  async function aoCopiar() {
    try { await navigator.clipboard?.writeText(texto); } catch { /* sem permissão */ }
    setCopiado(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopiado(false), 4000);
  }
  return <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={aoCopiar} className="tap inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover">{copiado ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}{rotulo}</button><span role="status" aria-live="polite" className="text-sm font-semibold text-success">{copiado ? mensagemCopiado : ''}</span></div>;
}
