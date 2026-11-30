'use client';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Truck } from 'lucide-react';
import { z } from 'zod';
import { calcularFreteProduto, type CalculoFreteDados } from '@/app/(loja)/produtos/[slug]/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cepSchema } from '@/lib/schemas/endereco';

const formCepSchema = z.object({ cep: cepSchema });
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatarCep = (c: string) => c.replace(/^(\d{5})(\d{3})$/, '$1-$2');
const formatarPeso = (g: number) => (g >= 1000 ? `${(g / 1000).toFixed(2).replace('.', ',')} kg` : `${g} g`);
export interface CalculadoraFreteCepProps { produtoId: string; pesoGramas: number; }

export function CalculadoraFreteCep({ produtoId, pesoGramas }: CalculadoraFreteCepProps) {
  const [resultado, setResultado] = useState<CalculoFreteDados | null>(null);
  const { register, handleSubmit, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<z.input<typeof formCepSchema>, unknown, z.output<typeof formCepSchema>>({ resolver: zodResolver(formCepSchema), mode: 'onBlur', defaultValues: { cep: '' } });
  async function enviar(dados: z.output<typeof formCepSchema>) {
    clearErrors('root'); setResultado(null);
    const res = await calcularFreteProduto({ produtoId, cep: dados.cep, quantidade: 1 });
    if (res.ok) { setResultado(res.dados); return; }
    const erroCep = res.errors?.cep?.[0];
    if (erroCep) setError('cep', { type: 'server', message: erroCep }, { shouldFocus: true }); // [FORM-19]
    const erroGeral = res.erro ?? (!erroCep ? Object.values(res.errors ?? {}).flat()[0] : undefined);
    if (erroGeral) setError('root', { type: 'server', message: erroGeral });
  }
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="mt-5 rounded-xl border border-border-strong bg-background p-4">
      <label htmlFor="cep-frete" className="flex items-center gap-2 text-sm font-semibold text-foreground"><Truck aria-hidden="true" className="size-4 text-primary-text" strokeWidth={1.75} /><span>Calcular Frete e prazo</span></label>
      <p id="cep-frete-ajuda" className="mt-0.5 text-xs text-muted-foreground">Simule antes do login. Peso unitário: <span className="num">{formatarPeso(pesoGramas)}</span>.</p>
      <div className="mt-2 flex items-center gap-2"><Input id="cep-frete" type="text" inputMode="numeric" autoComplete="postal-code" maxLength={9} placeholder="00000-000" disabled={isSubmitting} aria-invalid={!!errors.cep} aria-describedby={errors.cep ? 'cep-frete-ajuda cep-frete-erro' : 'cep-frete-ajuda'} className="code flex-1" {...register('cep')} /><Button type="submit" variant="outline" disabled={isSubmitting}>{isSubmitting ? 'Calculando...' : 'Calcular'}</Button></div>
      {errors.cep?.message && <p id="cep-frete-erro" role="alert" className="mt-2 text-xs font-medium text-destructive">{errors.cep.message}</p>}
      {errors.root?.message && <p role="alert" className="mt-2 rounded-lg bg-destructive-soft p-2.5 text-xs font-medium text-destructive">{errors.root.message}</p>}
      {resultado && <div role="status" aria-live="polite" className="mt-3 space-y-1 rounded-lg bg-card p-3 text-sm shadow-hairline"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-foreground">Entrega padrão · CEP <span className="code">{formatarCep(resultado.cep)}</span></span>{resultado.freteGratis ? <span className="font-semibold text-success">Frete grátis</span> : <span className="num font-semibold text-foreground">{BRL.format(resultado.valorCentavos / 100)}</span>}</div><p className="text-xs text-muted-foreground">Prazo estimado: <strong className="num text-foreground">até {resultado.prazoEntregaDiasUteis} {resultado.prazoEntregaDiasUteis === 1 ? 'dia útil' : 'dias úteis'}</strong></p>{!resultado.freteGratis && resultado.faltaParaFreteGratisCentavos > 0 && <p className="num text-xs text-muted-foreground">Faltam {BRL.format(resultado.faltaParaFreteGratisCentavos / 100)} para Frete grátis.</p>}</div>}
    </form>
  );
}
