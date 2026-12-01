'use client';
import Link from 'next/link';
import * as nextNavigation from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { confirmarPedidoCheckout, revisarPedidoCheckout, type ErroConfirmacaoCheckout, type RevisaoPedidoSaida } from '@/app/(loja)/checkout/actions';
import { criarPagamentoPedido } from '@/app/(loja)/checkout/[pedidoId]/pagamento/actions';
import { Button } from '@/components/ui/button';
import { detectarBandeiraCartao, ultimos4DigitosCartao } from '@/lib/cartao';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { AcaoErro } from '@/lib/erros-api';
import { AlertaConflitoCheckout } from './AlertaConflitoCheckout';
import { useCheckout } from './EstadoCheckout';

type EstadoRevisao = { status: 'carregando' } | { status: 'pronto'; revisao: RevisaoPedidoSaida } | { status: 'erro'; erro: string; codigo?: string; acao?: AcaoErro };
function resolverUseRouter(): () => { push: (href: string) => void } | null {
  try { return typeof nextNavigation.useRouter === 'function' ? nextNavigation.useRouter : () => null; } catch { return () => null; }
}
const obterRouter = resolverUseRouter();
const formatarCep = (cep: string) => cep.replace(/^(\d{5})(\d{3})$/, '$1-$2');
const clsLinkAcao = 'tap inline-flex items-center rounded-lg border border-border-strong bg-card px-3 text-xs font-medium text-foreground hover:bg-muted';

function textoPagamento(revisao: RevisaoPedidoSaida, numeroCartao?: string) {
  if (revisao.formaPagamento === 'PIX') return { titulo: 'PIX — à vista', detalhe: `Total à vista: ${formatarCentavosBrl(revisao.totalCentavos)}`, prazo: 'Prazo de Pagamento: 30 minutos a partir da criação do Pedido, sem renovação.' };
  if (revisao.formaPagamento === 'BOLETO') return { titulo: 'Boleto bancário — à vista', detalhe: `Total à vista: ${formatarCentavosBrl(revisao.totalCentavos)}`, prazo: 'Vencimento em 3 dias corridos a partir da criação do Pedido, sem renovação.' };
  const bandeira = numeroCartao ? detectarBandeiraCartao(numeroCartao) : null, ultimos4 = numeroCartao ? ultimos4DigitosCartao(numeroCartao) : '';
  const mascara = [bandeira, ultimos4 ? `final ${ultimos4}` : null].filter(Boolean).join(' · ');
  const op = revisao.opcoesParcelamento.find((o) => o.parcelas === revisao.parcelas);
  const detalhe = revisao.parcelas === 1 ? `1x de ${formatarCentavosBrl(revisao.totalCentavos)} à vista (sem juros)` : op ? `${op.parcelas}x de ${formatarCentavosBrl(op.valorParcelaCentavos)} sem juros${op.valorPrimeiraParcelaCentavos !== op.valorParcelaCentavos ? ` (1ª parcela ${formatarCentavosBrl(op.valorPrimeiraParcelaCentavos)})` : ''}` : `${revisao.parcelas}x sem juros`;
  return { titulo: `Cartão de crédito${mascara ? ` (${mascara})` : ''}`, detalhe, prazo: 'Prazo de Pagamento: 30 minutos a partir da criação do Pedido.' };
}

export function EtapaRevisao({ onConfirmar }: { onConfirmar?: () => void } = {}) {
  const { enderecoEntregaId, formaPagamento, parcelas, cartao, cupomCodigo, irParaEtapa, definirPagamento, definirRevisao } = useCheckout();
  const router = obterRouter();
  const [tentativa, setTentativa] = useState(0), reqRef = useRef(0), confirmandoRef = useRef(false);
  const [confirmando, setConfirmando] = useState(false), [erroConfirmacao, setErroConfirmacao] = useState<ErroConfirmacaoCheckout | null>(null);
  const [estado, setEstado] = useState<EstadoRevisao>(() => (enderecoEntregaId ? { status: 'carregando' } : { status: 'erro', erro: 'Selecione um endereço de entrega para revisar o pedido.' }));
  useEffect(() => {
    if (!enderecoEntregaId) return;
    const req = ++reqRef.current;
    void revisarPedidoCheckout({ enderecoEntregaId, formaPagamento, parcelas, cupomCodigo }).then((res) => {
      if (req !== reqRef.current) return;
      if (res.ok) { definirRevisao(res.revisao); setEstado({ status: 'pronto', revisao: res.revisao }); }
      else { definirRevisao(null); setEstado({ status: 'erro', erro: res.erro, codigo: res.codigo, acao: res.acao }); }
    }).catch(() => { if (req === reqRef.current) { definirRevisao(null); setEstado({ status: 'erro', erro: 'Não foi possível carregar a revisão do pedido. Tente novamente.' }); } });
  }, [enderecoEntregaId, formaPagamento, parcelas, cupomCodigo, tentativa, definirRevisao]);
  const tentarDeNovo = () => { setErroConfirmacao(null); definirRevisao(null); setEstado({ status: 'carregando' }); setTentativa((t) => t + 1); };
  const revisao = estado.status === 'pronto' ? estado.revisao : null, end = revisao?.enderecoEntrega ?? null, pag = revisao ? textoPagamento(revisao, cartao?.numero) : null;
  const carregandoRevisao = estado.status === 'carregando', bloquearConfirmacao = confirmando || estado.status !== 'pronto';
  const aoConfirmar = async () => {
    if (bloquearConfirmacao) return;
    if (onConfirmar) { onConfirmar(); return; }
    if (confirmandoRef.current || !revisao || !enderecoEntregaId) return;
    if (formaPagamento === 'CARTAO_CREDITO' && !cartao) { setErroConfirmacao({ ok: false, erro: 'Informe os dados do cartão de crédito na etapa de pagamento para confirmar o pedido.' }); irParaEtapa('pagamento'); return; }
    confirmandoRef.current = true; setConfirmando(true); setErroConfirmacao(null);
    const parcEnvio = formaPagamento === 'CARTAO_CREDITO' ? parcelas : 1;
    const cartaoEnvio = formaPagamento === 'CARTAO_CREDITO' && cartao ? { numero: cartao.numero, nomeTitular: cartao.nome, validade: cartao.validade, cvv: cartao.cvv } : undefined;
    try {
      const res = await confirmarPedidoCheckout({ enderecoEntregaId, formaPagamento, parcelas: parcEnvio, cupomCodigo, revisaoHash: revisao.revisaoHash });
      if (!res.ok) { setErroConfirmacao(res); return; }
      await criarPagamentoPedido(res.pedido.id, { formaPagamento, parcelas: parcEnvio, ...(cartaoEnvio ? { cartao: cartaoEnvio } : {}) }).catch(() => null);
      definirPagamento({ formaPagamento, parcelas, cartao: null });
      router?.push(`/checkout/${res.pedido.id}/pagamento`);
    } catch {
      setErroConfirmacao({ ok: false, erro: 'Não foi possível confirmar o pedido. Tente novamente.' });
    } finally { confirmandoRef.current = false; setConfirmando(false); }
  };

  return (
    <section aria-labelledby="titulo-etapa-revisao" className="space-y-5 rounded-xl bg-card p-5 shadow-hairline">
      <div><h2 id="titulo-etapa-revisao" className="text-lg font-semibold">4. Revisão do Pedido</h2><p className="mt-1 text-sm text-muted-foreground">Confira itens, endereço, forma de pagamento, frete, descontos e total antes de confirmar.</p></div>
      {carregandoRevisao && <div id="status-revisao-checkout" role="status" aria-live="polite" aria-busy="true" className="rounded-xl border border-border bg-muted/50 p-4 text-sm text-muted-foreground">Calculando revisão do pedido...</div>}
      {estado.status === 'erro' && (
        <div role="alert" className="space-y-3 rounded-xl border border-destructive bg-destructive-soft p-4 text-sm text-destructive">
          <p className="font-medium">{estado.erro}</p>
          <div className="flex flex-wrap items-center gap-2">
            {enderecoEntregaId ? <Button type="button" variant="outline" size="sm" onClick={tentarDeNovo}>Tentar de novo</Button> : <Button type="button" variant="outline" size="sm" onClick={() => irParaEtapa('endereco')}>Escolher endereço</Button>}
            {estado.acao?.tipo === 'redirecionar' && <Link href={estado.acao.destino} className={clsLinkAcao}>{estado.acao.destino.startsWith('/verificar-email') ? 'Verificar e-mail' : 'Voltar ao Carrinho'}</Link>}
            {estado.codigo === 'ESTOQUE_INSUFICIENTE' && <Link href="/carrinho" className={clsLinkAcao}>Voltar ao Carrinho</Link>}
          </div>
        </div>
      )}
      {revisao && end && pag && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-border bg-muted/40 p-4">
              <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Endereço de Entrega</h3><Button type="button" variant="outline" size="sm" aria-label="Alterar endereço de entrega" onClick={() => irParaEtapa('endereco')}>Alterar</Button></div>
              <p className="mt-2 text-sm font-medium text-foreground">{end.destinatario}</p>
              <p className="mt-0.5 text-sm text-foreground">{end.logradouro}, {end.numero}{end.complemento ? `, ${end.complemento}` : ''} — {end.bairro}, {end.cidade}/{end.uf}</p>
              <p className="mt-1 text-xs text-muted-foreground">CEP <span className="code">{formatarCep(end.cep)}</span> · Região de Frete {revisao.regiaoFreteDigito} · {revisao.freteGratis ? 'Frete grátis' : formatarCentavosBrl(revisao.freteCentavos)} · Prazo: {revisao.prazoEntregaDiasUteis} {revisao.prazoEntregaDiasUteis === 1 ? 'dia útil' : 'dias úteis'}</p>
            </div>
            <div className="rounded-xl border border-border bg-muted/40 p-4">
              <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Forma de Pagamento</h3><Button type="button" variant="outline" size="sm" aria-label="Alterar forma de pagamento" onClick={() => irParaEtapa('pagamento')}>Alterar</Button></div>
              <p className="mt-2 text-sm font-medium text-foreground">{pag.titulo}</p><p className="num mt-0.5 text-sm text-foreground">{pag.detalhe}</p><p className="mt-1 text-xs text-muted-foreground">{pag.prazo}</p>
            </div>
          </div>
          <div className="rounded-xl border border-border p-4">
            <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Produtos do Pedido</h3><Link href="/carrinho" className={clsLinkAcao}>Alterar carrinho</Link></div>
            <ul className="mt-3 divide-y divide-border text-sm">{revisao.itens.map((item) => (<li key={item.produtoId} className="flex items-center justify-between gap-2 py-2.5"><div className="min-w-0"><p className="font-medium text-foreground">{item.produtoNome}{item.promocaoId && <span className="ml-1.5 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-text">Promoção</span>}</p><p className="num text-xs text-muted-foreground">Qtd.: {item.quantidade} · Unitário: {formatarCentavosBrl(item.precoUnitarioCentavos)}</p></div><span className="num shrink-0 font-semibold text-foreground">{formatarCentavosBrl(item.totalCentavos)}</span></li>))}</ul>
            <dl className="mt-3 space-y-2 border-t border-border pt-3 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Subtotal</dt><dd className="num font-medium">{formatarCentavosBrl(revisao.subtotalCentavos)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Descontos{revisao.cupomCodigo ? ` (${revisao.cupomCodigo})` : ''}</dt><dd className={revisao.descontoCupomCentavos > 0 ? 'num font-medium text-success' : 'num font-medium'}>{revisao.descontoCupomCentavos > 0 ? `-${formatarCentavosBrl(revisao.descontoCupomCentavos)}` : formatarCentavosBrl(0)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Frete</dt><dd className={revisao.freteGratis ? 'num font-semibold text-success' : 'num font-medium'}>{revisao.freteGratis ? 'Grátis' : formatarCentavosBrl(revisao.freteCentavos)}</dd></div>
              <div className="flex items-baseline justify-between gap-2 border-t border-border pt-3"><dt className="font-semibold">Total à vista</dt><dd className="num text-2xl font-semibold tracking-tight">{formatarCentavosBrl(revisao.totalCentavos)}</dd></div>
            </dl>
          </div>
        </>
      )}
      {erroConfirmacao && <AlertaConflitoCheckout conflito={erroConfirmacao} itensRevisao={revisao?.itens} onAtualizarRevisao={tentarDeNovo} />}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4"><Button type="button" variant="outline" onClick={() => irParaEtapa('pagamento')}>Voltar</Button><Button type="button" disabled={bloquearConfirmacao} aria-disabled={bloquearConfirmacao} aria-busy={confirmando || carregandoRevisao} aria-describedby={carregandoRevisao ? 'status-revisao-checkout' : undefined} onClick={() => { void aoConfirmar(); }}>{confirmando ? 'Confirmando...' : 'Confirmar Pedido'}</Button></div>
    </section>
  );
}
