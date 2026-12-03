'use client';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Botão cliente mínimo para acionar a impressão do comprovante (RN-PED-10). */
export function BotaoImprimir() {
  return (
    <Button type="button" onClick={() => window.print()} className="print:hidden">
      <Printer aria-hidden="true" className="size-4" strokeWidth={1.75} />
      Imprimir
    </Button>
  );
}
