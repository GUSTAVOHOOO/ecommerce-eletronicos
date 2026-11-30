import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';

const ESTILOS = {
  aviso: { caixa: 'border-warning-strong bg-warning-soft p-3 text-warning', Icone: AlertTriangle, cor: 'text-warning-strong', role: 'status' as const },
  sucesso: { caixa: 'border-success bg-success-soft p-4 text-success', Icone: CheckCircle2, cor: '', role: 'status' as const },
  erro: { caixa: 'border-destructive bg-destructive-soft p-3 text-destructive', Icone: AlertCircle, cor: '', role: 'alert' as const },
} as const;

export function SenhaAviso({
  tipo,
  semRole,
  children,
}: {
  tipo: keyof typeof ESTILOS;
  semRole?: boolean;
  children: ReactNode;
}) {
  const { caixa, Icone, cor, role } = ESTILOS[tipo];
  return (
    <div role={semRole ? undefined : role} className={`flex items-start gap-2.5 rounded-lg border text-sm ${caixa}`}>
      <Icone aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${cor}`} strokeWidth={2} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
