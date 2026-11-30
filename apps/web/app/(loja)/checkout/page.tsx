import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { EtapaEndereco } from '@/components/checkout/EtapaEndereco';
import { EtapaIdentificacao } from '@/components/checkout/EtapaIdentificacao';
import { EtapaPagamento } from '@/components/checkout/EtapaPagamento';
import { EtapaRevisao } from '@/components/checkout/EtapaRevisao';
import { ResumoPedido } from '@/components/checkout/ResumoPedido';
import { normalizarEtapaCheckout } from '@/components/checkout/etapas';
import { obterCarrinho } from '@/lib/carrinho';
import { exigirPapel } from '@/lib/dal';

export const metadata: Metadata = { title: 'Checkout' };
export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ etapa?: string | string[] }> }) {
  const usuario = await exigirPapel('CLIENTE', { retorno: '/checkout' });
  const carrinho = await obterCarrinho({ retorno: '/checkout' });
  if (carrinho.itens.length === 0) redirect('/carrinho');
  const etapa = normalizarEtapaCheckout((await searchParams).etapa);
  if (!usuario.emailVerificado && etapa !== 'identificacao') redirect('/checkout');
  const conteudoEtapa = etapa === 'endereco' ? <EtapaEndereco /> : etapa === 'pagamento' ? <EtapaPagamento /> : etapa === 'revisao' ? <EtapaRevisao /> : <EtapaIdentificacao usuario={usuario} />;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Finalizar Pedido</h1>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12"><div className="min-w-0 lg:col-span-8">{conteudoEtapa}</div><ResumoPedido carrinho={carrinho} /></div>
    </div>
  );
}
