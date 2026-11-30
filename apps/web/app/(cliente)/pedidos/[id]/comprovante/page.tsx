import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { BotaoImprimir } from '@/components/pedido/BotaoImprimir';
import { obterComprovantePedido, type ComprovantePedido } from '@/lib/comprovante';
import { formatarCentavosBrl } from '@/lib/dinheiro';

export const metadata: Metadata = { title: 'Comprovante do Pedido' };
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const STATUS: Record<ComprovantePedido['status'], string> = { AGUARDANDO_PAGAMENTO: 'Aguardando Pagamento', PAGO: 'Pago', EM_SEPARACAO: 'Em Separação', ENVIADO: 'Enviado', ENTREGUE: 'Entregue', CANCELADO: 'Cancelado' };
const cepBr = (cep: string) => cep.replace(/^(\d{5})(\d{3})$/, '$1-$2');
const textoPagamento = (c: ComprovantePedido) => c.formaPagamento === 'PIX' ? 'PIX à vista' : c.formaPagamento === 'BOLETO' ? 'Boleto bancário'
  : `Cartão de crédito${c.cartaoBandeira ? ` (${c.cartaoBandeira})` : ''}${c.cartaoUltimos4 ? ` •••• ${c.cartaoUltimos4}` : ''} — ${c.parcelas}x sem juros`;

export default async function ComprovantePedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const c = await obterComprovantePedido((await params).id);
  if (!c) notFound();
  const end = c.enderecoEntrega;
  return (
    <div className="min-h-dvh print:bg-white print:text-black">
      <div className="print:hidden"><CabecalhoVitrine clienteLogado /></div>
      <main id="conteudo" className="mx-auto max-w-3xl px-4 py-8 print:max-w-none print:bg-white print:p-0 print:text-black">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href={`/pedidos/${c.pedidoId}`} prefetch={false} className="tap inline-flex items-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium hover:bg-muted">Voltar para o Pedido</Link>
          <BotaoImprimir />
        </div>
        <article aria-labelledby="titulo-comprovante" className="space-y-6 rounded-xl bg-card p-6 shadow-hairline print:rounded-none print:bg-white print:p-0 print:text-black print:shadow-none">
          <header className="border-b border-border pb-4 print:border-neutral-300">
            <h1 id="titulo-comprovante" className="text-xl font-semibold tracking-tight sm:text-2xl">Comprovante do Pedido <span className="code">#{c.numero}</span></h1>
            <p className="mt-1 text-sm text-muted-foreground print:text-black">Emitido em <time dateTime={c.criadoEm} className="num">{DATA_BR.format(new Date(c.criadoEm))}</time> · Status: <strong>{STATUS[c.status]}</strong></p>
            <div className="mt-3 text-xs text-muted-foreground print:text-black"><p className="font-semibold text-foreground print:text-black">{c.loja.razaoSocial} · CNPJ <span className="code">{c.loja.cnpj}</span></p><p>{c.loja.endereco} · {c.loja.contatoEmail} · {c.loja.contatoTelefone}</p></div>
          </header>
          <section aria-labelledby="titulo-entrega" className="grid gap-4 border-b border-border pb-4 text-sm sm:grid-cols-2 print:border-neutral-300">
            <div><h2 id="titulo-entrega" className="font-semibold">Cliente</h2><p className="mt-1">{c.clienteNome}</p></div>
            <div><h2 className="font-semibold">Endereço de Entrega</h2><p className="mt-1">{end.destinatario}</p><p>{end.logradouro}, {end.numero}{end.complemento ? ` — ${end.complemento}` : ''}</p><p>{end.bairro} — {end.cidade}/{end.uf} · CEP <span className="code">{cepBr(end.cep)}</span></p><p className="text-xs text-muted-foreground print:text-black">Prazo estimado: {c.prazoEntregaDiasUteis} dia(s) útil(eis)</p></div>
          </section>
          <section aria-labelledby="titulo-itens">
            <h2 id="titulo-itens" className="mb-2 text-base font-semibold">Itens do Pedido</h2>
            <table className="w-full border-collapse text-sm">
              <thead><tr className="border-b border-border text-left text-muted-foreground print:border-neutral-300 print:text-black"><th className="py-2 pr-2">Produto</th><th className="py-2 px-2 text-right">Qtd.</th><th className="py-2 px-2 text-right">Unitário</th><th className="py-2 pl-2 text-right">Total</th></tr></thead>
              <tbody>{c.itens.map((it) => <tr key={it.id} className="border-b border-border print:border-neutral-200"><td className="py-2 pr-2"><span className="font-medium">{it.produtoNome}</span> <span className="text-xs text-muted-foreground print:text-black">({it.produtoMarca})</span></td><td className="num py-2 px-2 text-right">{it.quantidade}</td><td className="num py-2 px-2 text-right">{formatarCentavosBrl(it.precoUnitarioCentavos)}</td><td className="num py-2 pl-2 text-right font-medium">{formatarCentavosBrl(it.totalCentavos)}</td></tr>)}</tbody>
            </table>
          </section>
          <section aria-labelledby="titulo-totais" className="border-b border-border pb-4 print:border-neutral-300">
            <h2 id="titulo-totais" className="sr-only">Totais e pagamento</h2>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground print:text-black">Subtotal</dt><dd className="num font-medium">{formatarCentavosBrl(c.subtotalCentavos)}</dd></div>
              {c.descontoCupomCentavos > 0 && <div className="flex justify-between gap-2"><dt className="text-muted-foreground print:text-black">Desconto{c.cupomCodigo ? ` (${c.cupomCodigo})` : ''}</dt><dd className="num font-medium text-success print:text-black">-{formatarCentavosBrl(c.descontoCupomCentavos)}</dd></div>}
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground print:text-black">Frete</dt><dd className="num font-medium">{c.freteCentavos === 0 ? 'Grátis' : formatarCentavosBrl(c.freteCentavos)}</dd></div>
              <div className="flex justify-between gap-2 border-t border-border pt-2 text-base font-semibold print:border-neutral-300"><dt>Total</dt><dd className="num">{formatarCentavosBrl(c.totalCentavos)}</dd></div>
              <div className="flex justify-between gap-2 pt-2"><dt className="text-muted-foreground print:text-black">Forma de pagamento</dt><dd className="text-right font-medium">{textoPagamento(c)}</dd></div>
            </dl>
          </section>
          <footer className="space-y-1 text-xs text-muted-foreground print:text-black"><p>{c.avisoGarantiaLegal}</p><p>{c.avisoDireitoArrependimento}</p></footer>
        </article>
      </main>
      <footer className="mt-8 border-t border-border py-4 text-center text-xs text-muted-foreground print:hidden">Volt Eletrônicos · Comprovante do Pedido #{c.numero}</footer>
    </div>
  );
}
