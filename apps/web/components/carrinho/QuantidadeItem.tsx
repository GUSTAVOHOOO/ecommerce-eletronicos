// [UC-CAR-01] Exibição da quantidade do item; ponto de extensão isolado para controles interativos na M2-06.
export interface QuantidadeItemProps {
  produtoId: string; produtoNome: string; quantidade: number; estoqueDisponivel: number; produtoDesativado: boolean;
}
export function QuantidadeItem({ produtoId, produtoNome, quantidade, estoqueDisponivel, produtoDesativado }: QuantidadeItemProps) {
  return (
    <div data-produto-id={produtoId} data-estoque-disponivel={estoqueDisponivel} aria-label={`Quantidade de ${produtoNome}`} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm text-muted-foreground">
      <span>Quantidade: <strong className="num font-semibold text-foreground">{quantidade}</strong></span>
      {produtoDesativado && <span className="text-xs font-medium text-destructive">Item fora do subtotal</span>}
    </div>
  );
}
