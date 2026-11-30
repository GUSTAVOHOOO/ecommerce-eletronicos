import Link from 'next/link';
import { CLS_BTN_OUTLINE, CLS_BTN_PRIMARIO } from '@/components/estados/erro-util';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default function ProdutoNaoEncontrado() {
  return (
    <section role="status" className="mx-auto max-w-2xl rounded-xl border border-destructive/30 bg-card p-6 shadow-hairline">
      <Badge variant="destructive">Produto indisponível</Badge>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground">Produto indisponível</h1>
      <p className="mt-2 text-sm text-muted-foreground">Este Produto não existe ou foi desativado no catálogo e não pode ser adicionado ao Carrinho.</p>
      <div className="mt-4 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">Preservação de histórico</p>
        <p className="mt-1">Pedidos antigos que incluíram este Produto continuam exibindo o registro congelado em Meus Pedidos.</p>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button type="button" disabled>Adicionar ao Carrinho</Button>
        <Link href="/busca" className={CLS_BTN_PRIMARIO}>Ver produtos ativos</Link>
        <Link href="/" className={CLS_BTN_OUTLINE}>Ir para a página inicial</Link>
      </div>
    </section>
  );
}
