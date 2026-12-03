import { CheckCircle2, Clock, Package, PackageCheck, Truck, XCircle } from 'lucide-react';
import type { StatusPedido } from '@/lib/pedidos';

export const STATUS_PEDIDO_ORDEM = ['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO'] as const satisfies readonly StatusPedido[];
export const STATUS_PEDIDO_META = {
  AGUARDANDO_PAGAMENTO: { rotulo: 'Aguardando Pagamento', badge: 'bg-warning-soft text-warning border-warning-strong', Icone: Clock },
  PAGO: { rotulo: 'Pago', badge: 'bg-success-soft text-success border-success', Icone: CheckCircle2 },
  EM_SEPARACAO: { rotulo: 'Em Separação', badge: 'bg-primary-soft text-primary-text border-primary', Icone: Package },
  ENVIADO: { rotulo: 'Enviado', badge: 'bg-muted text-foreground border-border-strong', Icone: Truck },
  ENTREGUE: { rotulo: 'Entregue', badge: 'bg-success-soft text-success border-success', Icone: PackageCheck },
  CANCELADO: { rotulo: 'Cancelado', badge: 'bg-destructive-soft text-destructive border-destructive', Icone: XCircle },
} as const;

export const normalizarStatusPedido = (valor?: string): StatusPedido | undefined =>
  valor && Object.hasOwn(STATUS_PEDIDO_META, valor) ? (valor as StatusPedido) : undefined;

export function BadgeStatusPedido({ status }: { status: StatusPedido }) {
  const { rotulo, badge, Icone } = STATUS_PEDIDO_META[status];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge}`}><Icone aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />{rotulo}</span>;
}
