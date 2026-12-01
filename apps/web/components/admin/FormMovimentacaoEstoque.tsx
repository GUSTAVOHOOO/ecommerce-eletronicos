'use client';
// [UC-ADM-03] [RN-EST-01..05] Formulário de entrada ou ajuste manual de estoque.
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { registrarMovimentacaoEstoqueAdmin, type ResultadoMovimentacaoEstoque } from '@/app/(admin)/admin/produtos/[id]/estoque/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { CriarMovimentacaoEstoqueEntrada } from '@/lib/admin-estoque';

const movimentacaoFormSchema = z.object({
  tipo: z.enum(['ENTRADA', 'AJUSTE'], { error: 'Selecione o tipo de movimentação.' }),
  quantidade: z.number({ error: 'Informe uma quantidade inteira diferente de zero.' }).int('Informe uma quantidade inteira.').refine((n) => n !== 0, 'A quantidade não pode ser zero.'),
  motivo: z.string({ error: 'Informe o motivo da movimentação.' }).trim().min(3, 'Informe o motivo com pelo menos 3 caracteres.').max(500, 'O motivo deve ter no máximo 500 caracteres.'),
}).refine((d) => d.tipo !== 'ENTRADA' || d.quantidade > 0, { path: ['quantidade'], error: 'Na entrada de estoque, a quantidade deve ser positiva.' });
export interface FormMovimentacaoEstoqueProps { produtoId: string; estoqueAtual: number; aoEnviar?: (produtoId: string, dados: CriarMovimentacaoEstoqueEntrada) => Promise<ResultadoMovimentacaoEstoque>; }
const CAMPOS = ['tipo', 'quantidade', 'motivo'] as const;

export function FormMovimentacaoEstoque({ produtoId, estoqueAtual, aoEnviar = registrarMovimentacaoEstoqueAdmin }: FormMovimentacaoEstoqueProps) {
  const router = useRouter(), [sucesso, setSucesso] = useState<string | null>(null), [pendente, iniciar] = useTransition();
  const { register, handleSubmit, reset, setError, clearErrors, formState: { errors } } = useForm<CriarMovimentacaoEstoqueEntrada>({ resolver: zodResolver(movimentacaoFormSchema), mode: 'onSubmit', reValidateMode: 'onChange', defaultValues: { tipo: 'ENTRADA', motivo: '' } });
  const enviar = (dados: CriarMovimentacaoEstoqueEntrada) => {
    setSucesso(null); clearErrors();
    iniciar(async () => {
      const res = await aoEnviar(produtoId, dados);
      if (res.ok) {
        const sinal = res.movimentacao.quantidade > 0 ? `+${res.movimentacao.quantidade}` : String(res.movimentacao.quantidade);
        setSucesso(`Movimentação gravada (${res.movimentacao.tipo}, ${sinal}). Novo estoque: ${res.movimentacao.estoqueResultante} unidade(s).`);
        reset({ tipo: dados.tipo, motivo: '' }); router.refresh(); return;
      }
      for (const c of CAMPOS) { const m = res.errors?.[c]?.[0]; if (m) setError(c, { type: 'server', message: m }, { shouldFocus: true }); }
      if (res.erro && !CAMPOS.some((c) => res.errors?.[c]?.[0])) setError('root', { type: 'server', message: res.erro });
    });
  };
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4 rounded-xl bg-card p-5 shadow-hairline">
      <div><h2 className="text-base font-semibold text-foreground">Registrar entrada ou ajuste</h2><p className="num mt-0.5 text-xs text-muted-foreground">Saldo atual de referência: {estoqueAtual} unidade(s).</p></div>
      {errors.root?.message && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{errors.root.message}</p>}
      {sucesso && <p role="status" aria-live="polite" className="rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success">{sucesso}</p>}
      <div className="space-y-1"><label htmlFor="mov-tipo" className="text-sm font-medium text-foreground">Tipo de movimentação</label><select id="mov-tipo" aria-invalid={!!errors.tipo} aria-describedby={errors.tipo ? 'mov-tipo-erro' : undefined} className="min-h-12 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground aria-invalid:border-destructive" {...register('tipo')}><option value="ENTRADA">Entrada (soma positiva)</option><option value="AJUSTE">Ajuste (positivo ou negativo)</option></select>{errors.tipo && <p id="mov-tipo-erro" role="alert" className="text-xs font-medium text-destructive">{errors.tipo.message}</p>}</div>
      <div className="space-y-1"><label htmlFor="mov-quantidade" className="text-sm font-medium text-foreground">Quantidade</label><Input id="mov-quantidade" type="number" step={1} inputMode="numeric" placeholder="Ex.: 10 ou -2 para ajuste" aria-invalid={!!errors.quantidade} aria-describedby={errors.quantidade ? 'mov-quantidade-erro' : undefined} className="num" {...register('quantidade', { valueAsNumber: true })} />{errors.quantidade && <p id="mov-quantidade-erro" role="alert" className="text-xs font-medium text-destructive">{errors.quantidade.message}</p>}</div>
      <div className="space-y-1"><label htmlFor="mov-motivo" className="text-sm font-medium text-foreground">Motivo obrigatório</label><Input id="mov-motivo" type="text" placeholder="Ex.: Nota de compra 4521 ou Contagem física" aria-invalid={!!errors.motivo} aria-describedby={errors.motivo ? 'mov-motivo-erro' : undefined} {...register('motivo')} />{errors.motivo && <p id="mov-motivo-erro" role="alert" className="text-xs font-medium text-destructive">{errors.motivo.message}</p>}</div>
      <Button type="submit" className="w-full" disabled={pendente}>{pendente ? 'Gravando...' : 'Gravar movimentação'}</Button>
    </form>
  );
}
