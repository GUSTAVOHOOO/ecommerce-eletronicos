'use client';
import type { Control, FieldErrors, UseFormRegister } from 'react-hook-form';
import { useWatch } from 'react-hook-form';
import { TabelaParcelas, type OpcaoParcelamentoItem } from '@/components/TabelaParcelas';
import { Input } from '@/components/ui/input';
import { detectarBandeiraCartao, extrairDigitosCartao, mascararNumeroCartao, mascararValidadeCartao } from '@/lib/cartao';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { CartaoPagamentoEntradaForm, CartaoPagamentoForm } from '@/lib/schemas/pagamento';
type CampoCartao = 'numero' | 'nomeTitular' | 'validade' | 'cvv';
const formatarOpcaoParcela = (op: OpcaoParcelamentoItem) => {
  const total = formatarCentavosBrl(op.totalCentavos);
  return op.parcelas === 1 ? `1x de ${total} à vista (sem juros)` : `${op.parcelas}x de ${formatarCentavosBrl(op.valorParcelaCentavos)} sem juros (total ${total}${op.valorPrimeiraParcelaCentavos !== op.valorParcelaCentavos ? ` · 1ª parcela ${formatarCentavosBrl(op.valorPrimeiraParcelaCentavos)}` : ''})`;
};
export interface CamposCartaoProps { register: UseFormRegister<CartaoPagamentoEntradaForm>; control: Control<CartaoPagamentoEntradaForm, unknown, CartaoPagamentoForm>; errors: FieldErrors<CartaoPagamentoEntradaForm>; totalCentavos: number; opcoesParcelas: OpcaoParcelamentoItem[]; mostrarTabela?: boolean }
export function CamposCartao({ register, control, errors, totalCentavos, opcoesParcelas, mostrarTabela = true }: CamposCartaoProps) {
  const bandeira = detectarBandeiraCartao(useWatch({ control, name: 'numero' }) ?? '');
  const campo = (nome: CampoCartao, id: string, rotulo: string, op: { autoComplete: string; inputMode?: 'numeric'; maxLength?: number; placeholder: string; className?: string; dica?: string; mascara?: (v: string) => string }) => {
    const reg = register(nome), erro = errors[nome]?.message, idErro = `${id}-erro`, idDica = op.dica ? `${id}-dica` : undefined;
    return <div className="space-y-1"><label htmlFor={id} className="block text-sm font-medium">{rotulo} <span className="text-primary-text">*</span></label><Input id={id} type="text" inputMode={op.inputMode} autoComplete={op.autoComplete} maxLength={op.maxLength} placeholder={op.placeholder} className={op.className} aria-invalid={Boolean(erro)} aria-describedby={[idDica, erro ? idErro : undefined].filter(Boolean).join(' ') || undefined} {...reg} onChange={(e) => { if (op.mascara) e.target.value = op.mascara(e.target.value); void reg.onChange(e); }} />{op.dica && <p id={idDica} className="text-xs text-muted-foreground">{op.dica}</p>}{erro && <p id={idErro} role="alert" className="text-sm font-medium text-destructive">{erro}</p>}</div>;
  };
  return <div className="space-y-4 rounded-xl border border-border bg-background p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">Dados do cartão de crédito</p><span role="status" aria-live="polite" className="rounded-full bg-card px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">Bandeira: {bandeira ?? 'aguardando número'}</span></div>
    {campo('numero', 'cc-numero', 'Número do cartão', { inputMode: 'numeric', autoComplete: 'cc-number', maxLength: 23, placeholder: '0000 0000 0000 0000', className: 'code', dica: 'Dígitos agrupados de 4 em 4 automaticamente e validados no navegador.', mascara: mascararNumeroCartao })}
    {campo('nomeTitular', 'cc-nome', 'Nome impresso no cartão', { autoComplete: 'cc-name', placeholder: 'ANA BEATRIZ SOUZA', className: 'uppercase' })}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{campo('validade', 'cc-validade', 'Validade (MM/AA)', { inputMode: 'numeric', autoComplete: 'cc-exp', maxLength: 5, placeholder: '12/30', className: 'code', mascara: mascararValidadeCartao })}{campo('cvv', 'cc-cvv', 'CVV', { inputMode: 'numeric', autoComplete: 'cc-csc', maxLength: 4, placeholder: '123', className: 'code', mascara: (v) => extrairDigitosCartao(v).slice(0, 4) })}</div>
    <div className="space-y-1"><label htmlFor="cc-parcelas" className="block text-sm font-medium">Parcelamento (sem juros · parcela mínima R$ 50,00) <span className="text-primary-text">*</span></label><select id="cc-parcelas" aria-invalid={Boolean(errors.parcelas)} aria-describedby={errors.parcelas ? 'cc-parcelas-erro' : undefined} className="num tap w-full rounded-lg border border-input bg-card px-3 py-2 text-base text-foreground aria-invalid:border-destructive" {...register('parcelas')}>{opcoesParcelas.map((op) => <option key={op.parcelas} value={String(op.parcelas)}>{formatarOpcaoParcela(op)}</option>)}</select>{errors.parcelas && <p id="cc-parcelas-erro" role="alert" className="text-sm font-medium text-destructive">{errors.parcelas.message}</p>}<p className="text-xs text-muted-foreground">Preço à vista: <strong className="num text-foreground">{formatarCentavosBrl(totalCentavos)}</strong>. O sistema nunca grava número completo do cartão nem CVV — apenas a bandeira e os 4 últimos dígitos.</p>{mostrarTabela && <TabelaParcelas precoAtualCentavos={totalCentavos} opcoes={opcoesParcelas} />}</div>
  </div>;
}
