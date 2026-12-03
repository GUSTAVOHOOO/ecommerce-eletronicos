'use client';
// [UC-ADM-08] [RN-CAN-02] [RN-CAN-05] [FORM-01] [FORM-18] [FORM-19] Cancelamento de pedido pelo Administrador com motivo obrigatório.
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { cancelarPedidoAdmin, type ResultadoCancelarPedidoAdmin } from '@/app/(admin)/admin/pedidos/[id]/actions';
import { Button } from '@/components/ui/button';
import { formatarCentavosBrl } from '@/lib/dinheiro';
import type { StatusPedido } from '@/lib/pedidos';
export interface FormCancelarPedidoAdminProps { pedidoId: string; numeroPedido: number; status: StatusPedido; totalCentavos: number; aoCancelar?: (pedidoId: string, entrada: { motivo: string }) => Promise<ResultadoCancelarPedidoAdmin>; }
const STATUS_CANCELAVEIS = new Set<StatusPedido>(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO']);
const formSchema = z.object({ motivo: z.string({ error: 'Informe o motivo obrigatório do cancelamento (RN-CAN-02).' }).trim().min(5, 'Informe o motivo obrigatório do cancelamento (mínimo 5 caracteres).').max(500, 'O motivo deve ter no máximo 500 caracteres.') });
type FormDados = z.infer<typeof formSchema>;
export function FormCancelarPedidoAdmin({ pedidoId, numeroPedido, status, totalCentavos, aoCancelar = cancelarPedidoAdmin }: FormCancelarPedidoAdminProps) {
  const router = useRouter(), [sucesso, setSucesso] = useState<string | null>(null);
  const { register, handleSubmit, setError, clearErrors, reset, formState: { errors, isSubmitting } } = useForm<FormDados>({ resolver: zodResolver(formSchema), mode: 'onSubmit', reValidateMode: 'onChange', defaultValues: { motivo: '' } });
  const podeCancelar = STATUS_CANCELAVEIS.has(status), jaPago = status === 'PAGO' || status === 'EM_SEPARACAO';
  if (!podeCancelar && !sucesso) return null;
  const enviar = async (dados: FormDados) => {
    setSucesso(null); clearErrors('root');
    const res = await aoCancelar(pedidoId, dados);
    if (res.ok) { reset(); setSucesso(jaPago ? `Pedido #${numeroPedido} cancelado com motivo registrado. Estoque e cupom devolvidos e estorno solicitado.` : `Pedido #${numeroPedido} cancelado com motivo registrado. Estoque e cupom devolvidos.`); router.refresh(); return; }
    const msgCampo = res.errors?.motivo?.[0];
    if (msgCampo) setError('motivo', { type: 'server', message: msgCampo }, { shouldFocus: true });
    if (res.erro) { setError('root', { type: 'server', message: res.erro }); router.refresh(); }
  };
  return (
    <section aria-labelledby="titulo-cancelar-pedido-admin" className="rounded-xl border border-destructive/40 bg-card p-5 shadow-hairline">
      <div role="status" aria-live="polite" aria-atomic="true" className={sucesso ? 'rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success' : 'sr-only'}>{sucesso ?? ''}</div>
      {podeCancelar && !sucesso && (<>
        <h2 id="titulo-cancelar-pedido-admin" className="text-base font-semibold text-foreground">Cancelar Pedido como Administrador</h2>
        <p className="mt-1 text-sm text-muted-foreground">{jaPago ? `Devolve o estoque, libera o cupom e solicita estorno automático de ${formatarCentavosBrl(totalCentavos)}. O motivo será gravado no Histórico do Pedido (RN-CAN-02).` : 'Devolve o estoque, libera o cupom e cancela o pagamento pendente sem cobrança. O motivo será gravado no Histórico do Pedido (RN-CAN-02).'}</p>
        <form onSubmit={handleSubmit(enviar)} noValidate className="mt-4 space-y-3">
          {errors.root && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{errors.root.message}</p>}
          <div><label htmlFor="motivo-cancelamento-admin" className="block text-sm font-medium text-foreground">Motivo obrigatório do cancelamento</label><textarea id="motivo-cancelamento-admin" rows={3} {...register('motivo')} aria-invalid={!!errors.motivo} aria-describedby={errors.motivo ? 'motivo-cancelamento-erro' : undefined} placeholder="Descreva o motivo do cancelamento para registro no Histórico do Pedido." className="mt-1 min-h-24 w-full rounded-lg border border-input bg-card p-3 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive" />{errors.motivo && <p id="motivo-cancelamento-erro" role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.motivo.message}</p>}</div>
          <div className="flex justify-end"><Button type="submit" variant="destructive" disabled={isSubmitting} aria-busy={isSubmitting}>{isSubmitting ? 'Cancelando...' : 'Confirmar cancelamento'}</Button></div>
        </form>
      </>)}
    </section>
  );
}
