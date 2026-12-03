import { BadgeStatusPedido } from '@/components/pedido/BadgeStatusPedido';
import type { PedidoDetalheSaida, StatusPedido } from '@/lib/pedidos';

export type EntradaHistoricoPedido = PedidoDetalheSaida['historico'][number];
export interface LinhaDoTempoProps { readonly historico: readonly EntradaHistoricoPedido[]; }
export const AUTOR_HISTORICO_ROTULO: Record<EntradaHistoricoPedido['autorPapel'], string> = { CLIENTE: 'Cliente', OPERADOR_LOGISTICO: 'Operador Logístico', ADMINISTRADOR: 'Administrador', SISTEMA: 'Sistema' };
const PONTO: Record<StatusPedido, string> = { AGUARDANDO_PAGAMENTO: 'bg-warning-strong', PAGO: 'bg-success', EM_SEPARACAO: 'bg-primary', ENVIADO: 'bg-foreground', ENTREGUE: 'bg-success', CANCELADO: 'bg-destructive' };
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/** Exibe a Linha do Tempo cronológica do Histórico do Pedido (RN-PED-09). */
export function LinhaDoTempo({ historico }: LinhaDoTempoProps) {
  const ordenados = [...historico].sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm));
  if (ordenados.length === 0) return <p className="mt-4 text-sm text-muted-foreground">Nenhum registro no histórico até o momento.</p>;
  return (
    <ol aria-label="Linha do Tempo do Histórico do Pedido" className="mt-4 space-y-4 border-l-2 border-border pl-5">
      {ordenados.map((item, i) => (
        <li key={item.id} className="relative">
          <span aria-hidden="true" className={`absolute -left-6.5 top-2 size-3 rounded-full ring-4 ring-card ${i === ordenados.length - 1 ? PONTO[item.statusNovo] : 'bg-border-strong'}`} />
          <div className={`rounded-lg border border-border p-3 ${i === ordenados.length - 1 ? 'bg-muted/50' : 'bg-card'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><BadgeStatusPedido status={item.statusNovo} /><time dateTime={item.criadoEm} className="num text-xs font-medium text-muted-foreground">{DATA_BR.format(new Date(item.criadoEm))}</time></div>
            {item.observacao && <p className="mt-2 text-sm text-foreground">{item.observacao}</p>}
            <p className="mt-1 text-xs text-muted-foreground">Autor: {AUTOR_HISTORICO_ROTULO[item.autorPapel]}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
