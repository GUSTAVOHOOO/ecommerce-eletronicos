'use client';
// [UC-LOG-03] [RN-LOG-01] [D-18] [D-62] [FORM-09..11] Formulário de expedição com aviso de imutabilidade e confirmação em 2 passos.
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { expedirPedido, type ResultadoExpedirPedido } from '@/app/(logistica)/operacao/pedidos/actions';
import type { StatusPedidoOperacao } from '@/components/operacao/BotaoIniciarSeparacao';
import { Button } from '@/components/ui/button';
import { expedirPedidoSchema, ROTULO_TRANSPORTADORA, TRANSPORTADORAS, type ExpedirPedidoDados, type ExpedirPedidoForm } from '@/lib/schemas/operacao';

export interface FormExpedicaoProps { pedidoId: string; numeroPedido: number; status: StatusPedidoOperacao; temOcorrenciaAberta: boolean; erroInicial?: string | null; aoExpedir?: (pedidoId: string, entrada: ExpedirPedidoDados) => Promise<ResultadoExpedirPedido>; }
const BACKDROP = 'fixed inset-0 z-50 bg-black/50 transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0', POPUP = 'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover p-6 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[200ms] ease-snappy data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0';
export function FormExpedicao({ pedidoId, numeroPedido, status, temOcorrenciaAberta, erroInicial = null, aoExpedir = expedirPedido }: FormExpedicaoProps) {
  const router = useRouter();
  const [confirmacao, setConfirmacao] = useState<ExpedirPedidoDados | null>(null), [enviando, setEnviando] = useState(false), [anuncio, setAnuncio] = useState<string | null>(null);
  const executandoRef = useRef(false), refGatilho = useRef<HTMLButtonElement>(null), refSeguro = useRef<HTMLButtonElement>(null);
  const { register, handleSubmit, setError, clearErrors, reset, formState: { errors } } = useForm<ExpedirPedidoForm, unknown, ExpedirPedidoDados>({ resolver: zodResolver(expedirPedidoSchema), mode: 'onBlur', defaultValues: { transportadora: '', codigoRastreio: '' } });
  const permitido = status === 'EM_SEPARACAO' && !temOcorrenciaAberta;
  const erroVisivel = errors.root?.message ?? erroInicial ?? null;
  if (!permitido && !anuncio && !erroVisivel) return null;
  const confirmar = async () => {
    if (!confirmacao || executandoRef.current) return;
    executandoRef.current = true; setEnviando(true); clearErrors('root');
    try {
      const res = await aoExpedir(pedidoId, confirmacao); setConfirmacao(null);
      if (res.ok) { reset(); setAnuncio(`Pedido #${numeroPedido} expedido via ${ROTULO_TRANSPORTADORA[res.transportadora]} (${res.codigoRastreio}).`); return; }
      for (const c of ['transportadora', 'codigoRastreio'] as const) { const m = res.errors?.[c]?.[0]; if (m) setError(c, { type: 'server', message: m }, { shouldFocus: true }); }
      if (res.erro) setError('root', { type: 'server', message: res.erro });
      if (res.conflito) router.replace(`/operacao/pedidos/${pedidoId}?conflito=${res.conflito}`, { scroll: false });
    } catch { setConfirmacao(null); setError('root', { type: 'server', message: 'Não foi possível expedir o pedido. Tente novamente.' }); }
    finally { executandoRef.current = false; setEnviando(false); }
  };
  return (
    <div className="w-full max-w-xl space-y-3">
      <div role="status" aria-live="polite" aria-atomic="true" className={anuncio ? 'rounded-lg border border-success bg-success-soft p-3 text-sm font-medium text-success' : 'sr-only'}>{anuncio ?? ''}</div>
      {erroVisivel && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">{erroVisivel}</p>}
      {permitido && (<section aria-labelledby="titulo-form-expedicao" className="rounded-xl border border-border bg-muted/40 p-4">
        <h2 id="titulo-form-expedicao" className="text-base font-semibold text-foreground">Expedir Pedido</h2>
        <p className="mt-2 rounded-lg border border-warning-strong bg-warning-soft p-3 text-xs font-medium text-warning">Depois de expedir, a transportadora e o código de rastreio não podem ser alterados.</p>
        <form onSubmit={handleSubmit((d) => { setAnuncio(null); clearErrors('root'); setConfirmacao(d); })} noValidate className="mt-3 space-y-3">
          <div><label htmlFor="transportadora" className="block text-sm font-medium text-foreground">Transportadora</label><select id="transportadora" {...register('transportadora')} aria-invalid={!!errors.transportadora} aria-describedby={errors.transportadora ? 'transportadora-erro' : undefined} className="tap mt-1 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground aria-invalid:border-destructive"><option value="">Selecione a transportadora</option>{TRANSPORTADORAS.map((t) => <option key={t} value={t}>{ROTULO_TRANSPORTADORA[t]}</option>)}</select>{errors.transportadora && <p id="transportadora-erro" role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.transportadora.message}</p>}</div>
          <div><label htmlFor="codigoRastreio" className="block text-sm font-medium text-foreground">Código de Rastreio</label><input id="codigoRastreio" type="text" autoComplete="off" {...register('codigoRastreio')} aria-invalid={!!errors.codigoRastreio} aria-describedby={errors.codigoRastreio ? 'codigoRastreio-erro' : undefined} placeholder="Ex.: BR928374651BR" className="code tap mt-1 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive" />{errors.codigoRastreio && <p id="codigoRastreio-erro" role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.codigoRastreio.message}</p>}</div>
          <div className="flex justify-end"><Button ref={refGatilho} type="submit" disabled={enviando}>Expedir pedido</Button></div>
        </form>
        <AlertDialog.Root open={confirmacao !== null} onOpenChange={(p) => { if (!enviando && !p) setConfirmacao(null); }}><AlertDialog.Portal><AlertDialog.Backdrop className={BACKDROP} /><AlertDialog.Popup data-motion="scale" initialFocus={refSeguro} finalFocus={refGatilho} className={POPUP}><AlertDialog.Title className="text-lg font-semibold text-foreground">Confirmar expedição do Pedido <span className="code">#{numeroPedido}</span>?</AlertDialog.Title><AlertDialog.Description className="mt-2 text-sm text-muted-foreground">Depois de expedir, a transportadora e o código de rastreio não podem ser alterados. Confira os dados antes de confirmar:</AlertDialog.Description>{confirmacao && <p className="mt-3 rounded-lg bg-muted p-3 text-sm text-foreground"><strong>{ROTULO_TRANSPORTADORA[confirmacao.transportadora]}</strong> · <span className="code font-semibold">{confirmacao.codigoRastreio}</span></p>}<div className="mt-5 flex flex-wrap justify-end gap-2"><AlertDialog.Close ref={refSeguro} render={<Button type="button" variant="outline" />}>Revisar dados</AlertDialog.Close><Button type="button" aria-busy={enviando} onClick={() => { void confirmar(); }}>{enviando ? 'Expedindo...' : 'Confirmar expedição'}</Button></div></AlertDialog.Popup></AlertDialog.Portal></AlertDialog.Root>
      </section>)}
    </div>
  );
}
