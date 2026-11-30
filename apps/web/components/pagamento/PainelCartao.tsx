'use client';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { criarPagamentoPedido } from '@/app/(loja)/checkout/[pedidoId]/pagamento/actions';
import { CamposCartao } from '@/components/checkout/CamposCartao';
import { calcularOpcoesParcelamento } from '@/components/checkout/EtapaPagamento';
import { PainelPix } from '@/components/pagamento/PainelPix';
import { Button } from '@/components/ui/button';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import type { PagamentoSaida } from '@/lib/pedidos';
import { cartaoPagamentoSchema, type CartaoPagamentoEntradaForm, type CartaoPagamentoForm } from '@/lib/schemas/pagamento';
export interface PainelCartaoProps { pedidoId: string; numeroPedido: number; valorCentavos: number; pagamentoInicial: PagamentoSaida | null; agoraServidor: string; expirado?: boolean; onAprovado?: () => void; onExpirar?: () => void }
export function PainelCartao({ pedidoId, numeroPedido, valorCentavos, pagamentoInicial, agoraServidor, expirado, onAprovado, onExpirar }: PainelCartaoProps) {
  const [pagamento, setPagamento] = useState<PagamentoSaida | null>(pagamentoInicial), [trocandoPix, setTrocandoPix] = useState(false);
  const opcoesParcelas = useMemo(() => calcularOpcoesParcelamento(valorCentavos), [valorCentavos]), maxParcelas = opcoesParcelas.at(-1)?.parcelas ?? 1;
  const { register, handleSubmit, control, reset, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<CartaoPagamentoEntradaForm, unknown, CartaoPagamentoForm>({ resolver: zodResolver(cartaoPagamentoSchema), mode: 'onBlur', reValidateMode: 'onChange', defaultValues: { numero: '', nomeTitular: '', validade: '', cvv: '', parcelas: String(Math.min(Math.max(1, pagamentoInicial?.parcelas ?? 1), maxParcelas)) } });
  if (pagamento?.forma === 'PIX') return <PainelPix numeroPedido={numeroPedido} valorCentavos={valorCentavos} pagamento={pagamento} agoraServidor={agoraServidor} expirado={expirado} onExpirar={onExpirar} />;
  if (expirado) return <section aria-labelledby="titulo-cartao-expirado" className="rounded-xl border border-destructive bg-card p-5 shadow-hairline"><span className="inline-flex rounded-full bg-destructive-soft px-3 py-1 text-xs font-semibold text-destructive">Prazo de Pagamento esgotado</span><h2 id="titulo-cartao-expirado" className="mt-3 text-lg font-semibold">Prazo esgotado</h2><p className="mt-2 text-sm text-muted-foreground">O prazo de 30 minutos para pagar este Pedido venceu e a reserva de estoque foi devolvida.</p><div className="mt-4"><Link href="/carrinho" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Refazer Pedido</Link></div></section>;
  if (pagamento?.status === 'APROVADO') return <section className="rounded-xl border border-success bg-card p-5 shadow-hairline"><p className="text-sm font-semibold text-success">Pagamento aprovado</p><p className="mt-1 text-sm text-muted-foreground">{pagamento.cartaoBandeira ? `${pagamento.cartaoBandeira} final ${pagamento.cartaoUltimos4 ?? ''} · ` : ''}{formatarCentavosBrl(valorCentavos)}.</p></section>;
  async function aoEnviarCartao(dados: CartaoPagamentoForm) {
    if (dados.parcelas > maxParcelas) { setError('parcelas', { message: `O parcelamento máximo para este total é de ${maxParcelas}x.` }, { shouldFocus: true }); return; }
    clearErrors('root');
    const res = await criarPagamentoPedido(pedidoId, { formaPagamento: 'CARTAO_CREDITO', parcelas: dados.parcelas, cartao: { numero: dados.numero, nomeTitular: dados.nomeTitular, validade: dados.validade, cvv: dados.cvv } });
    if (!res.ok) { if (res.codigo === 'PRAZO_PAGAMENTO_EXPIRADO') onExpirar?.(); if (res.errors) for (const [c, m] of Object.entries(res.errors)) if (m[0]) setError(c as keyof CartaoPagamentoEntradaForm, { type: 'server', message: m[0] }); if (res.erro) setError('root', { type: 'server', message: res.erro }); return; }
    setPagamento(res.pagamento);
    if (res.pagamento.status === 'APROVADO') onAprovado?.();
    else if (res.pagamento.status === 'RECUSADO') reset({ numero: '', nomeTitular: dados.nomeTitular, validade: dados.validade, cvv: '', parcelas: String(dados.parcelas) });
  }
  async function aoTrocarParaPix() {
    setTrocandoPix(true); clearErrors('root');
    const res = await criarPagamentoPedido(pedidoId, { formaPagamento: 'PIX' }); setTrocandoPix(false);
    if (!res.ok) { if (res.codigo === 'PRAZO_PAGAMENTO_EXPIRADO') onExpirar?.(); setError('root', { type: 'server', message: res.erro ?? MENSAGEM_ERRO_GERAL }); return; }
    setPagamento(res.pagamento);
  }
  return <section aria-labelledby="titulo-cartao" className="space-y-4 rounded-xl bg-card p-5 shadow-hairline"><h2 id="titulo-cartao" className="text-lg font-semibold">Pagamento com Cartão de Crédito</h2>{pagamento?.status === 'RECUSADO' && <div role="alert" className="rounded-xl border border-destructive bg-destructive-soft p-4 text-sm"><p className="font-semibold text-destructive">Pagamento recusado{pagamento.cartaoUltimos4 ? ` (${pagamento.cartaoBandeira ?? 'Cartão'} final ${pagamento.cartaoUltimos4})` : ''}</p><p className="mt-1 text-foreground">Motivo: <strong>{pagamento.motivoRecusa ?? 'Recusado pela operadora.'}</strong></p><p className="mt-1 text-xs text-muted-foreground">Tente outro cartão ou troque para PIX dentro do Prazo de Pagamento restante (sem renovação).</p></div>}<form onSubmit={handleSubmit(aoEnviarCartao)} noValidate className="space-y-4"><CamposCartao register={register} control={control} errors={errors} totalCentavos={valorCentavos} opcoesParcelas={opcoesParcelas} mostrarTabela={false} />{errors.root && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{errors.root.message}</p>}<div className="flex flex-wrap gap-2"><Button type="submit" disabled={isSubmitting || trocandoPix}>{isSubmitting ? 'Processando...' : pagamento?.status === 'RECUSADO' ? 'Tentar com outro cartão' : 'Pagar com cartão'}</Button><Button type="button" variant="outline" disabled={isSubmitting || trocandoPix} onClick={aoTrocarParaPix}>{trocandoPix ? 'Gerando PIX...' : 'Trocar para PIX'}</Button></div></form></section>;
}
