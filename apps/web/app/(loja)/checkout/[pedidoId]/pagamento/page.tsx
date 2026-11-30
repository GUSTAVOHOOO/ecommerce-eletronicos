import type { Metadata } from 'next';
import { StatusPagamento } from '@/components/pagamento/StatusPagamento';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { detalharMeuPedido, listarPagamentosPedido } from '@/lib/pedidos';
export const metadata: Metadata = { title: 'Pagamento do Pedido' };
export default async function PagamentoPedidoPage({ params }: { params: Promise<{ pedidoId: string }> }) {
  const { pedidoId } = await params, rota = `/checkout/${encodeURIComponent(pedidoId)}/pagamento`;
  await exigirPapel('CLIENTE', { retorno: rota });
  const pedido = await detalharMeuPedido(pedidoId, rota);
  const pagamentos = await listarPagamentosPedido(pedidoId, rota);
  const agoraServidor = new Date().toISOString();
  const pagamentoAtual = pagamentos.find((p) => p.status === 'PENDENTE') ?? pagamentos.find((p) => p.status === 'APROVADO') ?? pagamentos.at(-1) ?? pedido.pagamentos.at(-1) ?? null;
  const end = pedido.enderecoEntrega;
  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-card p-5 shadow-hairline"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pagamento do Pedido</p><h1 className="mt-1 text-2xl font-semibold tracking-tight">Pedido <span className="code">#{pedido.numero}</span></h1></section>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7"><StatusPagamento pedidoId={pedido.id} numeroPedido={pedido.numero} statusInicial={pedido.status} formaPagamento={pedido.formaPagamento} totalCentavos={pedido.totalCentavos} pagamentoAtual={pagamentoAtual} agoraServidor={agoraServidor} /></div>
        <aside aria-label="Resumo do Pedido" className="min-w-0 lg:col-span-5"><section className="rounded-xl bg-card p-5 shadow-hairline">
          <h2 className="text-base font-semibold">Resumo do Pedido</h2>
          <ul className="mt-3 divide-y divide-border text-sm">{pedido.itens.map((it) => <li key={it.id} className="flex justify-between gap-2 py-2"><span className="text-muted-foreground">{it.quantidade}× {it.produtoNome}</span><span className="num font-medium">{formatarCentavosBrl(it.totalCentavos)}</span></li>)}</ul>
          <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm"><div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="num font-medium">{formatarCentavosBrl(pedido.subtotalCentavos)}</dd></div>{pedido.descontoCupomCentavos > 0 ? <div className="flex justify-between"><dt className="text-muted-foreground">Desconto</dt><dd className="num font-medium text-success">-{formatarCentavosBrl(pedido.descontoCupomCentavos)}</dd></div> : null}<div className="flex justify-between"><dt className="text-muted-foreground">Frete</dt><dd className="num font-medium">{pedido.freteGratis ? 'Grátis' : formatarCentavosBrl(pedido.freteCentavos)}</dd></div><div className="flex items-baseline justify-between border-t border-border pt-2"><dt className="font-semibold">Total</dt><dd className="num text-xl font-semibold">{formatarCentavosBrl(pedido.totalCentavos)}</dd></div></dl>
          <div className="mt-4 border-t border-border pt-3 text-sm"><p className="font-semibold">Entrega</p><p className="mt-1 text-muted-foreground">{end.logradouro}, {end.numero} — {end.cidade}/{end.uf} · CEP <span className="code">{end.cep}</span></p></div>
        </section></aside>
      </div>
    </div>
  );
}
