'use client';

import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TabelaParcelas, type OpcaoParcelamentoItem } from '@/components/TabelaParcelas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { detectarBandeiraCartao, extrairDigitosCartao, mascararNumeroCartao, mascararValidadeCartao } from '@/lib/cartao';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import { cartaoPagamentoSchema, type CartaoPagamentoEntradaForm, type CartaoPagamentoForm } from '@/lib/schemas/pagamento';
import { useCheckout, type FormaPagamentoCheckout } from './EstadoCheckout';

export const PARCELA_MINIMA_CENTAVOS = 5000;

export function calcularOpcoesParcelamento(totalCentavos: number): OpcaoParcelamentoItem[] {
  const total = Math.max(0, Math.trunc(totalCentavos));
  const max = Math.min(12, Math.max(1, Math.floor(total / PARCELA_MINIMA_CENTAVOS)));
  return Array.from({ length: max }, (_, idx) => {
    const parcelas = idx + 1;
    const base = Math.floor(total / parcelas);
    return { parcelas, valorParcelaCentavos: base, valorPrimeiraParcelaCentavos: total - base * (parcelas - 1), totalCentavos: total };
  });
}

function formatarOpcaoParcela(op: OpcaoParcelamentoItem): string {
  const total = formatarCentavosBrl(op.totalCentavos);
  if (op.parcelas === 1) return `1x de ${total} à vista (sem juros)`;
  const resto = op.valorPrimeiraParcelaCentavos !== op.valorParcelaCentavos ? ` · 1ª parcela ${formatarCentavosBrl(op.valorPrimeiraParcelaCentavos)}` : '';
  return `${op.parcelas}x de ${formatarCentavosBrl(op.valorParcelaCentavos)} sem juros (total ${total}${resto})`;
}

const OPCOES: ReadonlyArray<{ valor: FormaPagamentoCheckout; titulo: string; destaque: string; cls: string; descricao: string }> = [
  { valor: 'PIX', titulo: 'PIX — à vista', destaque: 'Confirmação instantânea', cls: 'rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success', descricao: 'QR Code e código copia-e-cola gerados após confirmar o Pedido. Prazo de Pagamento de 30 minutos (sem renovação).' },
  { valor: 'CARTAO_CREDITO', titulo: 'Cartão de crédito — até 12x sem juros', destaque: 'Parcela mín. R$ 50,00', cls: 'num text-xs font-medium text-muted-foreground', descricao: 'Aprovação imediata pelo gateway simulado. Prazo de Pagamento de 30 minutos para eventuais novas tentativas.' },
  { valor: 'BOLETO', titulo: 'Boleto bancário — à vista', destaque: 'Prazo de 3 dias', cls: 'rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning', descricao: 'Vencimento em 3 dias corridos (sem renovação). Compensação em até 1 dia útil.' },
];

const clsCard = (ativo: boolean) => `tap flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${ativo ? 'border-primary bg-primary-soft' : 'border-border-strong bg-card hover:bg-muted'}`;
type CampoCartao = 'numero' | 'nomeTitular' | 'validade' | 'cvv';

export function EtapaPagamento() {
  const { formaPagamento, parcelas, cartao, carrinho, definirPagamento, irParaEtapa } = useCheckout();
  const [forma, setForma] = useState<FormaPagamentoCheckout>(formaPagamento);
  const totalCentavos = carrinho.totalEstimadoCentavos;
  const opcoesParcelas = useMemo(() => calcularOpcoesParcelamento(totalCentavos), [totalCentavos]);
  const maxParcelas = opcoesParcelas.at(-1)?.parcelas ?? 1;

  const { register, handleSubmit, control, getValues, setError, formState: { errors, isSubmitting } } = useForm<CartaoPagamentoEntradaForm, unknown, CartaoPagamentoForm>({
    resolver: zodResolver(cartaoPagamentoSchema), mode: 'onBlur', reValidateMode: 'onChange',
    defaultValues: { numero: cartao ? mascararNumeroCartao(cartao.numero) : '', nomeTitular: cartao?.nome ?? '', validade: cartao ? mascararValidadeCartao(cartao.validade) : '', cvv: cartao?.cvv ?? '', parcelas: String(Math.min(Math.max(1, parcelas), maxParcelas)) },
  });
  const bandeira = detectarBandeiraCartao(useWatch({ control, name: 'numero' }) ?? '');

  function sincronizar(alvo: FormaPagamentoCheckout) {
    if (alvo !== 'CARTAO_CREDITO') { definirPagamento({ formaPagamento: alvo }); return; }
    const v = getValues(), numero = extrairDigitosCartao(v.numero), p = Math.min(Math.max(1, Number(v.parcelas) || 1), maxParcelas);
    const temDados = Boolean(numero || v.nomeTitular || v.validade || v.cvv);
    definirPagamento({ formaPagamento: 'CARTAO_CREDITO', parcelas: p, cartao: temDados ? { numero, nome: v.nomeTitular, validade: v.validade, cvv: v.cvv } : null });
  }
  function aoVoltar() { sincronizar(forma); irParaEtapa('endereco'); }
  function aoAvancarSemCartao() { definirPagamento({ formaPagamento: forma }); irParaEtapa('revisao'); }
  function aoAvancarCartao(dados: CartaoPagamentoForm) {
    if (dados.parcelas > maxParcelas) { setError('parcelas', { message: `O parcelamento máximo para este total é de ${maxParcelas}x.` }, { shouldFocus: true }); return; }
    definirPagamento({ formaPagamento: 'CARTAO_CREDITO', parcelas: dados.parcelas, cartao: { numero: dados.numero, nome: dados.nomeTitular, validade: dados.validade, cvv: dados.cvv } });
    irParaEtapa('revisao');
  }

  const campo = (nome: CampoCartao, id: string, rotulo: string, op: { autoComplete: string; inputMode?: 'numeric'; maxLength?: number; placeholder: string; className?: string; dica?: string; mascara?: (v: string) => string }) => {
    const reg = register(nome), erro = errors[nome]?.message, idErro = `${id}-erro`, idDica = op.dica ? `${id}-dica` : undefined;
    const desc = [idDica, erro ? idErro : undefined].filter(Boolean).join(' ') || undefined;
    return (
      <div className="space-y-1">
        <label htmlFor={id} className="block text-sm font-medium">{rotulo} <span className="text-primary-text">*</span></label>
        <Input id={id} type="text" inputMode={op.inputMode} autoComplete={op.autoComplete} maxLength={op.maxLength} placeholder={op.placeholder} className={op.className} aria-invalid={Boolean(erro)} aria-describedby={desc} {...reg} onChange={(e) => { if (op.mascara) e.target.value = op.mascara(e.target.value); void reg.onChange(e); }} />
        {op.dica && <p id={idDica} className="text-xs text-muted-foreground">{op.dica}</p>}
        {erro && <p id={idErro} role="alert" className="text-sm font-medium text-destructive">{erro}</p>}
      </div>
    );
  };

  const rodape = (submeter: boolean) => (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
      <Button type="button" variant="outline" onClick={aoVoltar}>Voltar</Button>
      {submeter ? <Button type="submit" disabled={isSubmitting}>Continuar para Revisão</Button> : <Button type="button" onClick={aoAvancarSemCartao}>Continuar para Revisão</Button>}
    </div>
  );

  return (
    <section aria-labelledby="titulo-etapa-pagamento" className="rounded-xl bg-card p-5 shadow-hairline">
      <h2 id="titulo-etapa-pagamento" className="text-lg font-semibold">3. Forma de Pagamento</h2>
      <p className="mt-1 text-sm text-muted-foreground">Escolha PIX, cartão de crédito em até 12x sem juros ou boleto bancário.</p>
      <fieldset role="radiogroup" aria-labelledby="legenda-forma-pagamento" className="mt-4 space-y-3">
        <legend id="legenda-forma-pagamento" className="sr-only">Selecionar forma de pagamento</legend>
        {OPCOES.map((op) => {
          const ativo = forma === op.valor;
          return (
            <label key={op.valor} className={clsCard(ativo)}>
              <input type="radio" name="forma-pagamento" value={op.valor} checked={ativo} onChange={() => { setForma(op.valor); sincronizar(op.valor); }} className="mt-1 size-5 shrink-0 accent-primary" />
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold text-foreground">{op.titulo}</span><span className={op.cls}>{op.destaque}</span></div><p className="mt-1 text-xs text-muted-foreground">{op.descricao}</p></div>
            </label>
          );
        })}
      </fieldset>
      {forma === 'PIX' && (<><div className="mt-4 rounded-xl border border-border bg-muted/60 p-4 text-sm"><p className="font-semibold text-foreground">Como funciona o Pagamento por PIX</p><p className="mt-1 text-muted-foreground">Na próxima tela você revisa todos os valores. Ao confirmar o Pedido, exibimos o QR Code e o código copia-e-cola com prazo de 30 minutos. Total à vista: <strong className="num text-foreground">{formatarCentavosBrl(totalCentavos)}</strong>.</p></div>{rodape(false)}</>)}
      {forma === 'BOLETO' && (<><div className="mt-4 rounded-xl border border-warning-strong bg-warning-soft p-4 text-sm"><p className="font-semibold text-warning">Atenção ao Prazo de Pagamento do boleto</p><p className="mt-1 text-foreground">O boleto vence em <strong>3 dias corridos</strong> contados da criação do Pedido, sem renovação. Após criar o Pedido com boleto, não é possível trocar para PIX ou cartão — se precisar mudar, cancele o Pedido antes do envio e faça um novo.</p></div>{rodape(false)}</>)}
      {forma === 'CARTAO_CREDITO' && (
        <form onSubmit={handleSubmit(aoAvancarCartao)} noValidate className="mt-4">
          <div className="space-y-4 rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">Dados do cartão de crédito</p><span role="status" aria-live="polite" className="rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">Bandeira: {bandeira ?? 'aguardando número'}</span></div>
            {campo('numero', 'cc-numero', 'Número do cartão', { inputMode: 'numeric', autoComplete: 'cc-number', maxLength: 23, placeholder: '0000 0000 0000 0000', className: 'code', dica: 'Dígitos agrupados de 4 em 4 automaticamente e validados no navegador.', mascara: mascararNumeroCartao })}
            {campo('nomeTitular', 'cc-nome', 'Nome impresso no cartão', { autoComplete: 'cc-name', placeholder: 'ANA BEATRIZ SOUZA', className: 'uppercase' })}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {campo('validade', 'cc-validade', 'Validade (MM/AA)', { inputMode: 'numeric', autoComplete: 'cc-exp', maxLength: 5, placeholder: '12/30', className: 'code', mascara: mascararValidadeCartao })}
              {campo('cvv', 'cc-cvv', 'CVV', { inputMode: 'numeric', autoComplete: 'cc-csc', maxLength: 4, placeholder: '123', className: 'code', mascara: (v) => extrairDigitosCartao(v).slice(0, 4) })}
            </div>
            <div className="space-y-1">
              <label htmlFor="cc-parcelas" className="block text-sm font-medium">Parcelamento (sem juros · parcela mínima R$ 50,00) <span className="text-primary-text">*</span></label>
              <select id="cc-parcelas" aria-invalid={Boolean(errors.parcelas)} aria-describedby={errors.parcelas ? 'cc-parcelas-erro' : undefined} className="num tap w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground aria-invalid:border-destructive" {...register('parcelas')}>{opcoesParcelas.map((op) => <option key={op.parcelas} value={String(op.parcelas)}>{formatarOpcaoParcela(op)}</option>)}</select>
              {errors.parcelas && <p id="cc-parcelas-erro" role="alert" className="text-sm font-medium text-destructive">{errors.parcelas.message}</p>}
              <p className="text-xs text-muted-foreground">Preço à vista: <strong className="num text-foreground">{formatarCentavosBrl(totalCentavos)}</strong>. O sistema nunca grava número completo do cartão nem CVV — apenas a bandeira e os 4 últimos dígitos.</p>
              <TabelaParcelas precoAtualCentavos={totalCentavos} opcoes={opcoesParcelas} />
            </div>
          </div>
          {rodape(true)}
        </form>
      )}
    </section>
  );
}
