import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { AvaliacoesPedido } from '@/components/avaliacoes/AvaliacoesPedido';
import { AtualizadorPedidoAoVivo } from '@/components/pedido/AtualizadorPedidoAoVivo';
import { BadgeStatusPedido } from '@/components/pedido/BadgeStatusPedido';
import { BotaoCancelarPedido } from '@/components/pedido/BotaoCancelarPedido';
import { LinhaDoTempo } from '@/components/pedido/LinhaDoTempo';
import { listarMinhasAvaliacoes, type AvaliacaoClienteSaida } from '@/lib/avaliacoes';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { detalharMeuPedido, type PedidoDetalheSaida } from '@/lib/pedidos';

export const metadata: Metadata = { title: 'Detalhe do Pedido — Volt Eletrônicos', description: 'Acompanhe status, linha do tempo, rastreio, estorno, itens e endereço do seu pedido.' };
type Transportadora = NonNullable<PedidoDetalheSaida['transportadora']>;
type StatusEstorno = PedidoDetalheSaida['estornos'][number]['status'];
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const TRANSPORTADORA: Record<Transportadora, string> = { CORREIOS: 'Correios', JADLOG: 'Jadlog', LOGGI: 'Loggi', ENTREGA_PROPRIA: 'Entrega própria' };
const ESTORNO: Record<StatusEstorno, { rotulo: string; badge: string; desc: string; Icone: typeof Clock }> = {
  SOLICITADO: { rotulo: 'Solicitado', badge: 'bg-warning-soft text-warning border-warning-strong', desc: 'Aguardando confirmação do gateway para concluir o estorno no mesmo meio de pagamento.', Icone: Clock },
  CONCLUIDO: { rotulo: 'Concluído', badge: 'bg-success-soft text-success border-success', desc: 'Estorno concluído pelo gateway no mesmo meio de pagamento.', Icone: CheckCircle2 },
  FALHOU: { rotulo: 'Falhou', badge: 'bg-destructive-soft text-destructive border-destructive', desc: 'Não foi possível concluir o estorno automaticamente. Novas tentativas serão realizadas.', Icone: AlertTriangle },
};
const BTN_SEC = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted';
const BTN_PRI = 'tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover';
const cepBr = (cep: string) => cep.replace(/^(\d{5})(\d{3})$/, '$1-$2');
const textoPagamento = (p: PedidoDetalheSaida) => {
  if (p.formaPagamento === 'PIX') return 'PIX à vista';
  if (p.formaPagamento === 'BOLETO') return 'Boleto bancário';
  const c = p.pagamentos.find((x) => x.forma === 'CARTAO_CREDITO' && x.status === 'APROVADO') ?? p.pagamentos.find((x) => x.forma === 'CARTAO_CREDITO' && Boolean(x.cartaoUltimos4));
  return `Cartão de crédito${c?.cartaoBandeira ? ` (${c.cartaoBandeira})` : ''}${c?.cartaoUltimos4 ? ` •••• ${c.cartaoUltimos4}` : ''} — ${p.parcelas}x sem juros`;
};

export default async function DetalhePedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, retorno = `/pedidos/${id}`;
  await exigirPapel('CLIENTE', { retorno });
  const pedido = await detalharMeuPedido(id, retorno), end = pedido.enderecoEntrega;
  let minhasAvaliacoes: AvaliacaoClienteSaida[] = [];
  if (pedido.status === 'ENTREGUE') { try { minhasAvaliacoes = (await listarMinhasAvaliacoes({ page: 1, size: 50, retorno })).itens; } catch { /* mantém detalhe acessível sem avaliações */ } }
  const mostrarArrependimento = pedido.status === 'ENVIADO' || pedido.status === 'ENTREGUE';
  const freteGratis = pedido.freteGratis || pedido.freteCentavos === 0;
  return (
    <>
      <CabecalhoVitrine clienteLogado />
      <main id="conteudo" className="mx-auto max-w-6xl px-3 py-6 sm:px-4">
        <nav aria-label="Caminho de navegação" className="mb-2">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            <li><Link href="/pedidos" prefetch={false} className="tap inline-flex items-center rounded-lg px-2 hover:bg-muted hover:text-foreground">Meus Pedidos</Link></li>
            <li aria-hidden="true">/</li><li aria-current="page" className="code px-2 font-medium text-foreground">#{pedido.numero}</li>
          </ol>
        </nav>
        <section className="rounded-xl bg-card p-5 shadow-hairline">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-foreground">Pedido <span className="code">#{pedido.numero}</span></h1><BadgeStatusPedido status={pedido.status} /></div>
              <p className="text-sm text-muted-foreground">Realizado em <time dateTime={pedido.criadoEm} className="num">{DATA_BR.format(new Date(pedido.criadoEm))}</time> · Pagamento via {textoPagamento(pedido)}</p>
              {pedido.motivoCancelamento && <p className="text-sm text-destructive">Motivo do cancelamento: {pedido.motivoCancelamento}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pedido.status === 'AGUARDANDO_PAGAMENTO' && <Link href={`/checkout/${pedido.id}/pagamento`} prefetch={false} className={BTN_PRI}>Pagar agora</Link>}
              <Link href={`/pedidos/${pedido.id}/comprovante`} prefetch={false} className={BTN_SEC}>Ver comprovante</Link>
              <BotaoCancelarPedido pedidoId={pedido.id} numeroPedido={pedido.numero} status={pedido.status} totalCentavos={pedido.totalCentavos} itens={pedido.itens.map((it) => ({ nome: it.produtoNome, quantidade: it.quantidade }))} />
            </div>
          </div>
        </section>
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            {(pedido.transportadora || pedido.codigoRastreio) && (
              <section aria-labelledby="titulo-rastreio" className="rounded-xl bg-card p-5 shadow-hairline">
                <h2 id="titulo-rastreio" className="text-base font-semibold text-foreground">Transporte e Código de Rastreio</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 rounded-lg bg-muted p-4 sm:grid-cols-2">
                  {pedido.transportadora && <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Transportadora</dt><dd className="mt-0.5 text-base font-semibold text-foreground">{TRANSPORTADORA[pedido.transportadora]}</dd></div>}
                  {pedido.codigoRastreio && <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Código de Rastreio</dt><dd className="code mt-0.5 text-base font-semibold text-foreground">{pedido.codigoRastreio}</dd></div>}
                </dl>
              </section>
            )}
            {mostrarArrependimento && (
              <section aria-labelledby="titulo-arrependimento" className="rounded-xl border border-border bg-card p-5 shadow-hairline">
                <h2 id="titulo-arrependimento" className="text-base font-semibold text-foreground">Política de arrependimento (7 dias)</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">Como este Pedido já foi enviado, não é mais possível cancelá-lo pela tela. Conforme o Art. 49 do CDC, o Cliente tem direito de arrependimento em até 7 dias corridos após o recebimento; a devolução física está fora do escopo desta loja virtual — consulte nossos canais de contato no rodapé.</p>
              </section>
            )}
            {pedido.estornos.length > 0 && (
              <section aria-labelledby="titulo-estorno" className="space-y-3 rounded-xl border border-border bg-card p-5 shadow-hairline">
                <h2 id="titulo-estorno" className="text-base font-semibold text-foreground">Estorno do Pagamento</h2>
                <ul className="space-y-3">
                  {pedido.estornos.map((est) => {
                    const meta = ESTORNO[est.status], dataRef = est.concluidoEm ?? est.criadoEm;
                    return (<li key={est.id} className="rounded-lg border border-border bg-muted/40 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badge}`}><meta.Icone aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />{meta.rotulo}</span><time dateTime={dataRef} className="num text-xs text-muted-foreground">{DATA_BR.format(new Date(dataRef))}</time></div><p className="num mt-2 text-base font-semibold text-foreground">{formatarCentavosBrl(est.valorCentavos)}</p><p className="mt-1 text-sm text-foreground">{est.motivo}</p><p className="mt-1 text-xs text-muted-foreground">{meta.desc}</p></li>);
                  })}
                </ul>
              </section>
            )}
            <section aria-labelledby="titulo-historico" className="rounded-xl bg-card p-5 shadow-hairline">
              <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="titulo-historico" className="text-lg font-semibold text-foreground">Linha do Tempo do Histórico do Pedido</h2><span className="text-xs text-muted-foreground">Fuso: America/Sao_Paulo</span></div>
              <AtualizadorPedidoAoVivo pedidoId={pedido.id} />
              <LinhaDoTempo historico={pedido.historico} />
            </section>
            {pedido.status === 'ENTREGUE' && <AvaliacoesPedido pedidoId={pedido.id} status={pedido.status} itens={pedido.itens.map((it) => ({ id: it.id, produtoId: it.produtoId, produtoNome: it.produtoNome }))} avaliacoesExistentes={minhasAvaliacoes} />}
          </div>
          <aside aria-label="Dados congelados do Pedido" className="min-w-0 space-y-4 lg:col-span-5">
            <section aria-labelledby="titulo-itens" className="rounded-xl bg-card p-5 shadow-hairline">
              <h2 id="titulo-itens" className="text-base font-semibold text-foreground">Produtos do Pedido</h2>
              <ul className="mt-3 divide-y divide-border text-sm">{pedido.itens.map((it) => (<li key={it.id} className="flex items-start justify-between gap-3 py-3"><div className="min-w-0"><p className="font-medium text-foreground">{it.produtoNome}</p><p className="text-xs text-muted-foreground">{it.produtoMarca}</p><p className="num text-xs text-muted-foreground">Qtd.: {it.quantidade} · Unitário: {formatarCentavosBrl(it.precoUnitarioCentavos)}</p></div><span className="num shrink-0 font-semibold text-foreground">{formatarCentavosBrl(it.totalCentavos)}</span></li>))}</ul>
              <dl className="mt-2 space-y-1.5 border-t border-border pt-3 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Subtotal</dt><dd className="num font-medium">{formatarCentavosBrl(pedido.subtotalCentavos)}</dd></div>
                {pedido.descontoCupomCentavos > 0 && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Desconto{pedido.cupomCodigo ? ` (${pedido.cupomCodigo})` : ''}</dt><dd className="num font-medium text-success">-{formatarCentavosBrl(pedido.descontoCupomCentavos)}</dd></div>}
                <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Frete (Região {pedido.regiaoFreteDigito})</dt><dd className={`num font-semibold ${freteGratis ? 'text-success' : ''}`}>{freteGratis ? 'Grátis' : formatarCentavosBrl(pedido.freteCentavos)}</dd></div>
                <div className="flex items-baseline justify-between gap-2 border-t border-border pt-2"><dt className="font-semibold">Total</dt><dd className="num text-xl font-semibold">{formatarCentavosBrl(pedido.totalCentavos)}</dd></div>
              </dl>
            </section>
            <section aria-labelledby="titulo-endereco" className="rounded-xl bg-card p-5 text-sm shadow-hairline">
              <h2 id="titulo-endereco" className="text-base font-semibold text-foreground">Endereço de Entrega</h2>
              <p className="mt-2 font-medium text-foreground">{end.destinatario}</p><p className="text-muted-foreground">{end.logradouro}, {end.numero}{end.complemento ? `, ${end.complemento}` : ''} — {end.bairro}</p><p className="text-muted-foreground">{end.cidade}/{end.uf} · CEP <span className="code">{cepBr(end.cep)}</span></p>
              <p className="mt-2 text-xs text-muted-foreground">Prazo informado na compra: {pedido.prazoEntregaDiasUteis} {pedido.prazoEntregaDiasUteis === 1 ? 'dia útil' : 'dias úteis'} após confirmação do Pagamento.</p>
            </section>
          </aside>
        </div>
      </main>
    </>
  );
}
