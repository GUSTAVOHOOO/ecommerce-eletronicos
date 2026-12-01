'use client';
// [UC-ADM-09] [RN-LOG-03..04] [RN-CAN-02] [D-17] Formulário de resolução de Ocorrência com tratamento de 409 concorrente.
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { resolverOcorrenciaAdmin, type ResultadoResolverOcorrencia } from '@/app/(admin)/admin/ocorrencias/[id]/actions';
import { Button } from '@/components/ui/button';
import type { ResolverOcorrenciaEntrada } from '@/lib/admin-ocorrencias';
import { ROTULO_RESOLUCAO_OCORRENCIA } from '@/lib/schemas/operacao';

const formResolucaoSchema = z.object({ resolucao: z.enum(['SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO'], { error: 'Escolha entre liberar a separação ou cancelar o pedido.' }), observacao: z.string({ error: 'Informe o texto obrigatório.' }).trim().max(500, 'Informe no máximo 500 caracteres.') }).superRefine((d, c) => { if (d.observacao.length < 5) c.addIssue({ code: 'custom', path: ['observacao'], message: d.resolucao === 'PEDIDO_CANCELADO' ? 'Informe o motivo do cancelamento com pelo menos 5 caracteres.' : 'Informe a observação da liberação com pelo menos 5 caracteres.' }); });
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const fmtData = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : DATA_BR.format(d); };
const msgConflito = (res: Extract<ResultadoResolverOcorrencia, { ok: false }>) => { const base = res.erro ?? 'Esta ocorrência já foi resolvida por outro administrador.'; const d = res.detalheConcorrencia; const extras = [d?.resolucao && !base.includes(ROTULO_RESOLUCAO_OCORRENCIA[d.resolucao]) ? `Decisão registrada: ${ROTULO_RESOLUCAO_OCORRENCIA[d.resolucao]}.` : null, d?.resolvidaEm && !base.includes(d.resolvidaEm) && !base.includes(fmtData(d.resolvidaEm)) ? `Resolvida em ${fmtData(d.resolvidaEm)}.` : null].filter(Boolean); return extras.length ? `${base} ${extras.join(' ')}` : base; };
const CAMPOS = ['resolucao', 'observacao'] as const;
export interface FormResolverOcorrenciaProps { ocorrenciaId: string; numeroPedido: number; aoEnviar?: (ocorrenciaId: string, entrada: ResolverOcorrenciaEntrada) => Promise<ResultadoResolverOcorrencia>; }

export function FormResolverOcorrencia({ ocorrenciaId, numeroPedido, aoEnviar = resolverOcorrenciaAdmin }: FormResolverOcorrenciaProps) {
  const router = useRouter(), [sucesso, setSucesso] = useState<string | null>(null), [pendente, iniciar] = useTransition();
  const { register, handleSubmit, control, setError, clearErrors, formState: { errors } } = useForm<ResolverOcorrenciaEntrada>({ resolver: zodResolver(formResolucaoSchema), mode: 'onSubmit', reValidateMode: 'onChange', defaultValues: { observacao: '' } });
  const resolucao = useWatch({ control, name: 'resolucao' }), cancelar = resolucao === 'PEDIDO_CANCELADO';
  const enviar = (dados: ResolverOcorrenciaEntrada) => {
    setSucesso(null); clearErrors();
    iniciar(async () => {
      const res = await aoEnviar(ocorrenciaId, dados);
      if (res.ok) { setSucesso(res.ocorrencia.resolucao === 'PEDIDO_CANCELADO' ? `Ocorrência resolvida: Pedido #${numeroPedido} cancelado.` : `Ocorrência resolvida: separação liberada para o Pedido #${numeroPedido}.`); router.refresh(); return; }
      if (res.conflitoConcorrente) { setError('root', { type: 'server', message: msgConflito(res) }); router.replace(`/admin/ocorrencias/${ocorrenciaId}?conflito=ja-resolvida`); return; }
      for (const c of CAMPOS) { const m = res.errors?.[c]?.[0]; if (m) setError(c, { type: 'server', message: m }, { shouldFocus: true }); }
      if (res.erro && !CAMPOS.some((c) => res.errors?.[c]?.[0])) setError('root', { type: 'server', message: res.erro });
      if (res.recarregar) router.refresh();
    });
  };
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4 rounded-xl bg-card p-5 shadow-hairline">
      <div><h2 className="text-base font-semibold text-foreground">Resolver ocorrência</h2><p className="mt-0.5 text-xs text-muted-foreground">Escolha uma decisão para o Pedido #{numeroPedido}. Uma ocorrência só pode ser resolvida uma vez (RN-LOG-04).</p></div>
      {errors.root?.message && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{errors.root.message}</p>}
      {sucesso && <p role="status" aria-live="polite" className="rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success">{sucesso}</p>}
      <fieldset className="space-y-2" aria-invalid={!!errors.resolucao} aria-describedby={errors.resolucao ? 'occ-resolucao-erro' : undefined}><legend className="text-sm font-medium text-foreground">Decisão obrigatória</legend><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="tap flex cursor-pointer items-start gap-3 rounded-lg border border-border-strong bg-background p-3 hover:bg-muted"><input type="radio" value="SEPARACAO_LIBERADA" className="mt-1 size-4 accent-primary" {...register('resolucao')} /><span><span className="block text-sm font-semibold text-foreground">Liberar separação</span><span className="block text-xs text-muted-foreground">Grava observação no Histórico e libera o Pedido para avançar.</span></span></label><label className="tap flex cursor-pointer items-start gap-3 rounded-lg border border-border-strong bg-background p-3 hover:bg-muted"><input type="radio" value="PEDIDO_CANCELADO" className="mt-1 size-4 accent-destructive" {...register('resolucao')} /><span><span className="block text-sm font-semibold text-destructive">Cancelar pedido</span><span className="block text-xs text-muted-foreground">Cancela com motivo obrigatório, devolve estoque/cupom e solicita estorno.</span></span></label></div>{errors.resolucao && <p id="occ-resolucao-erro" role="alert" className="text-xs font-medium text-destructive">{errors.resolucao.message}</p>}</fieldset>
      <div className="space-y-1"><label htmlFor="occ-observacao" className="block text-sm font-medium text-foreground">{cancelar ? 'Motivo obrigatório do cancelamento' : 'Observação obrigatória da liberação'}</label><textarea id="occ-observacao" rows={4} placeholder={cancelar ? 'Ex.: Produto avariado sem unidade disponível para reposição.' : 'Ex.: Estoque conferido, separar normalmente.'} aria-invalid={!!errors.observacao} aria-describedby={errors.observacao ? 'occ-observacao-erro' : undefined} className="min-h-24 w-full rounded-lg border border-input bg-card p-3 text-base text-foreground aria-invalid:border-destructive" {...register('observacao')} />{errors.observacao && <p id="occ-observacao-erro" role="alert" className="text-xs font-medium text-destructive">{errors.observacao.message}</p>}</div>
      <div className="flex justify-end"><Button type="submit" variant={cancelar ? 'destructive' : 'default'} disabled={pendente}>{pendente ? 'Registrando decisão...' : cancelar ? 'Confirmar cancelamento do pedido' : resolucao === 'SEPARACAO_LIBERADA' ? 'Confirmar liberação da separação' : 'Confirmar decisão'}</Button></div>
    </form>
  );
}
