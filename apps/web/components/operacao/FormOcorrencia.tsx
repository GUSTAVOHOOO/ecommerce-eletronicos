'use client';
// [UC-LOG-02] [RN-LOG-02] [RN-LOG-03] [FORM-09..11] [FORM-18] [FORM-19] Formulário de ocorrência logística.
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { registrarOcorrencia, type ResultadoRegistrarOcorrencia } from '@/app/(logistica)/operacao/pedidos/actions';
import type { StatusPedidoOperacao } from '@/components/operacao/BotaoIniciarSeparacao';
import { Button } from '@/components/ui/button';
import { DESCRICAO_OCORRENCIA_MAX, DESCRICAO_OCORRENCIA_MIN, registrarOcorrenciaSchema, ROTULO_TIPO_OCORRENCIA, TIPOS_OCORRENCIA, type RegistrarOcorrenciaDados, type RegistrarOcorrenciaForm } from '@/lib/schemas/operacao';

export interface FormOcorrenciaProps { pedidoId: string; status: StatusPedidoOperacao; temOcorrenciaAberta: boolean; erroInicial?: string | null; aoRegistrar?: (pedidoId: string, entrada: RegistrarOcorrenciaDados) => Promise<ResultadoRegistrarOcorrencia>; }

export function FormOcorrencia({ pedidoId, status, temOcorrenciaAberta, erroInicial = null, aoRegistrar = registrarOcorrencia }: FormOcorrenciaProps) {
  const router = useRouter();
  const [sucesso, setSucesso] = useState<string | null>(null);
  const { register, control, handleSubmit, setError, clearErrors, reset, formState: { errors, isSubmitting } } = useForm<RegistrarOcorrenciaForm, unknown, RegistrarOcorrenciaDados>({ resolver: zodResolver(registrarOcorrenciaSchema), mode: 'onBlur', defaultValues: { tipo: '', descricao: '' } });
  const tamanho = (useWatch({ control, name: 'descricao', defaultValue: '' }) ?? '').length;
  const permitido = (status === 'PAGO' || status === 'EM_SEPARACAO') && !temOcorrenciaAberta;
  const erroVisivel = errors.root?.message ?? erroInicial ?? null;
  if (!permitido && !sucesso && !erroVisivel) return null;
  const enviar = async (dados: RegistrarOcorrenciaDados) => {
    setSucesso(null); clearErrors('root');
    const res = await aoRegistrar(pedidoId, dados);
    if (res.ok) { reset(); setSucesso('Ocorrência registrada. O status do pedido permanece inalterado e os administradores foram notificados.'); return; }
    for (const campo of ['tipo', 'descricao'] as const) { const m = res.errors?.[campo]?.[0]; if (m) setError(campo, { type: 'server', message: m }, { shouldFocus: true }); }
    if (res.erro) setError('root', { type: 'server', message: res.erro });
    if (res.conflito) router.replace(`/operacao/pedidos/${pedidoId}?conflito=${res.conflito}`, { scroll: false });
  };
  return (
    <section aria-labelledby={permitido ? 'titulo-form-ocorrencia' : undefined} className="space-y-3 rounded-xl bg-card p-5 shadow-hairline">
      <div role="status" aria-live="polite" aria-atomic="true" className={sucesso ? 'rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success' : 'sr-only'}>{sucesso ?? ''}</div>
      {erroVisivel && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{erroVisivel}</p>}
      {permitido && (<>
        <h2 id="titulo-form-ocorrencia" className="text-base font-semibold text-foreground">Registrar Ocorrência</h2>
        <p className="mt-2 rounded-lg border border-warning-strong bg-warning-soft p-3 text-xs text-warning">Registrar uma ocorrência não muda o status do pedido, mas bloqueia a separação e a expedição até a decisão do Administrador.</p>
        <form onSubmit={handleSubmit(enviar)} noValidate className="mt-4 space-y-4">
          <div><label htmlFor="tipo" className="block text-sm font-medium text-foreground">Tipo da Ocorrência</label><select id="tipo" {...register('tipo')} aria-invalid={!!errors.tipo} aria-describedby={errors.tipo ? 'tipo-erro' : undefined} className="tap mt-1 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground aria-invalid:border-destructive"><option value="">Selecione o tipo da Ocorrência</option>{TIPOS_OCORRENCIA.map((t) => <option key={t} value={t}>{ROTULO_TIPO_OCORRENCIA[t]}</option>)}</select>{errors.tipo && <p id="tipo-erro" role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.tipo.message}</p>}</div>
          <div><div className="flex items-center justify-between gap-2"><label htmlFor="descricao" className="text-sm font-medium text-foreground">Descrição do problema</label><span id="descricao-contador" className={`num text-xs font-medium ${tamanho > DESCRICAO_OCORRENCIA_MAX ? 'text-destructive' : 'text-muted-foreground'}`}>{tamanho}/{DESCRICAO_OCORRENCIA_MAX} (mín. {DESCRICAO_OCORRENCIA_MIN})</span></div><textarea id="descricao" rows={4} {...register('descricao')} aria-invalid={!!errors.descricao} aria-describedby={errors.descricao ? 'descricao-contador descricao-erro' : 'descricao-contador'} placeholder="Descreva a divergência de estoque, avaria ou inconsistência de endereço." className="mt-1 min-h-24 w-full rounded-lg border border-input bg-card p-3 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive" />{errors.descricao && <p id="descricao-erro" role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.descricao.message}</p>}</div>
          <div className="flex justify-end"><Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting}>{isSubmitting ? 'Registrando...' : 'Registrar Ocorrência'}</Button></div>
        </form>
      </>)}
    </section>
  );
}
