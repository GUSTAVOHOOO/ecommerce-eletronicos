// [D-25] [RN-CAR-02] [RN-CAR-05] [RNF-INT-07] Faixa acessível de avisos do Carrinho.
import { AlertTriangle, Ban } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { AvisoCarrinhoSaida, TipoAvisoCarrinho } from '@/lib/schemas/carrinho';

const META_AVISO: Record<TipoAvisoCarrinho, { rotulo: string; variante: 'warning' | 'destructive' }> = {
  PRECO_ALTERADO: { rotulo: 'Preço alterado', variante: 'warning' },
  QUANTIDADE_REDUZIDA: { rotulo: 'Quantidade reduzida', variante: 'warning' },
  ESTOQUE_INSUFICIENTE: { rotulo: 'Estoque reduzido', variante: 'warning' },
  PRODUTO_DESATIVADO: { rotulo: 'Produto desativado', variante: 'destructive' },
};
export function AvisosCarrinho({ avisos }: Readonly<{ avisos: AvisoCarrinhoSaida[] }>) {
  if (avisos.length === 0) return null;
  const Icone = avisos.some((a) => a.tipo === 'PRODUTO_DESATIVADO') ? Ban : AlertTriangle;
  return (
    <section role="status" aria-live="polite" aria-atomic="true" aria-label="Avisos do Carrinho" className="mt-4 rounded-xl border border-warning-strong bg-warning-soft p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-warning"><Icone aria-hidden="true" className="size-4 shrink-0 text-warning-strong" strokeWidth={1.75} />Atualizações importantes no seu Carrinho</p>
      <ul className="mt-2.5 space-y-2 text-sm text-foreground">
        {avisos.map((a, i) => (
          <li key={`${a.tipo}-${a.produtoId ?? i}`} className="flex flex-wrap items-center gap-2"><Badge variant={META_AVISO[a.tipo].variante}>{META_AVISO[a.tipo].rotulo}</Badge><span>{a.mensagem}</span></li>
        ))}
      </ul>
    </section>
  );
}
