import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export default function ProdutoNaoEncontrado() {
  return (
    <section role="status" className="mx-auto max-w-2xl rounded-xl border border-destructive/30 bg-card p-6 shadow-hairline">
      <Badge variant="destructive">Produto indisponível</Badge>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground">Produto indisponível</h1>
      <p className="mt-2 text-sm text-muted-foreground">Este Produto não existe ou foi desativado no catálogo e não pode ser adicionado ao Carrinho.</p>
      <div className="mt-5 flex flex-wrap gap-2"><Button type="button" disabled>Adicionar ao Carrinho</Button><Link href="/busca" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Ver produtos ativos</Link></div>
    </section>
  );
}
