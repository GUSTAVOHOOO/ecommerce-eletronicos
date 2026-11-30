// [UC-CAR-01] [RNF-DES-01] Contador do Carrinho 100% Server Component (zero JS extra na Home).
import { cookies } from 'next/headers';
import { lerCookieCarrinho, obterCarrinho } from '@/lib/carrinho';
import { lerCookie } from '@/lib/cookie';

export function BadgeCarrinho({ quantidade }: { quantidade: number }) {
  return (
    <span data-contador-carrinho className="num inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
      {quantidade}
    </span>
  );
}

export async function ContadorCarrinho() {
  let quantidade = 0;
  try {
    const store = await cookies();
    if (lerCookie(store, 'acesso') || (await lerCookieCarrinho(store))) {
      const carrinho = await obterCarrinho({ retorno: '/' });
      quantidade = carrinho.itens.reduce((acc, item) => acc + item.quantidade, 0);
    }
  } catch {
    quantidade = 0;
  }
  return <BadgeCarrinho quantidade={quantidade} />;
}
