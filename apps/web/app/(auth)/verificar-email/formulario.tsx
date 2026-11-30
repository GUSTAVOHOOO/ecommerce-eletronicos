'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { verificarEmailSchema } from '@/lib/schemas/auth';
import { confirmarEmail, reenviarVerificacao } from './actions';

const COOLDOWN_SEGUNDOS = 60;
export function FormularioVerificacao({ tokenInicial }: { tokenInicial?: string }) {
  const [confirmado, setConfirmado] = useState<string>();
  const [tokenExpirado, setTokenExpirado] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [reenviando, setReenviando] = useState(false);
  const [avisoReenvio, setAvisoReenvio] = useState<string>();
  const [erroReenvio, setErroReenvio] = useState<string>();
  const [exigirLogin, setExigirLogin] = useState(false);
  const bloqueioReenvio = useRef(false);
  const { register, handleSubmit, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<z.input<typeof verificarEmailSchema>, unknown, z.output<typeof verificarEmailSchema>>({ resolver: zodResolver(verificarEmailSchema), mode: 'onBlur', defaultValues: { token: tokenInicial ?? '' } });
  const emCooldown = cooldown > 0;
  useEffect(() => {
    if (!emCooldown) return;
    const id = window.setInterval(() => setCooldown((atual) => (atual <= 1 ? 0 : atual - 1)), 1000);
    return () => window.clearInterval(id);
  }, [emCooldown]);
  async function onSubmit(dados: z.output<typeof verificarEmailSchema>) {
    clearErrors('root'); setTokenExpirado(false);
    const res = await confirmarEmail(dados);
    if (res.ok) return setConfirmado(res.mensagem ?? 'E-mail verificado com sucesso.');
    if (res.tokenExpirado) setTokenExpirado(true);
    const erroCampo = res.errors?.token?.[0];
    if (erroCampo) setError('token', { type: 'server', message: erroCampo }, { shouldFocus: true });
    if (res.erro || !erroCampo) setError('root', { type: 'server', message: res.erro ?? MENSAGEM_ERRO_GERAL });
  }
  async function acionarReenvio() {
    if (bloqueioReenvio.current || cooldown > 0) return;
    bloqueioReenvio.current = true; setReenviando(true); setAvisoReenvio(undefined); setErroReenvio(undefined); setExigirLogin(false);
    try {
      const res = await reenviarVerificacao();
      if (res.jaVerificado) return setConfirmado(res.mensagem ?? 'Seu e-mail já está verificado.');
      if (res.ok) { setAvisoReenvio(res.mensagem ?? 'Enviamos um novo link de verificação para o seu e-mail.'); setCooldown(COOLDOWN_SEGUNDOS); return; }
      if (res.aguardarSegundos && res.aguardarSegundos > 0) setCooldown(res.aguardarSegundos);
      if (res.exigirLogin) setExigirLogin(true);
      setErroReenvio(res.erro ?? MENSAGEM_ERRO_GERAL);
    } catch { setErroReenvio(MENSAGEM_ERRO_GERAL); } finally { bloqueioReenvio.current = false; setReenviando(false); }
  }
  if (confirmado) return (
    <div className="space-y-4">
      <p role="status" className="rounded-lg bg-success-soft p-3 text-sm font-medium text-success">{confirmado}</p>
      <div className="flex flex-wrap gap-2">
        <Link href="/conta" className="tap inline-flex flex-1 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Ir para minha conta</Link>
        <Link href="/" className="tap inline-flex flex-1 items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium hover:bg-muted">Voltar à loja</Link>
      </div>
    </div>
  );
  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {errors.root?.message && <div role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive"><p>{errors.root.message}</p>{tokenExpirado && <p className="mt-1">Solicite um novo e-mail de verificação abaixo.</p>}</div>}
        <div className="space-y-1">
          <label htmlFor="token" className="block text-sm font-medium">Código de verificação</label>
          <Input id="token" type="text" autoComplete="off" className="code" aria-invalid={!!errors.token} aria-describedby={errors.token ? 'token-erro' : undefined} {...register('token')} />
          {errors.token?.message && <p id="token-erro" role="alert" className="text-sm text-destructive">{errors.token.message}</p>}
        </div>
        <Button type="submit" disabled={isSubmitting} className="w-full">{isSubmitting ? 'Confirmando...' : 'Confirmar e-mail'}</Button>
      </form>
      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground">Não recebeu o e-mail ou o link expirou?</p>
        {erroReenvio && <div role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive"><p>{erroReenvio}</p>{exigirLogin && <p className="mt-1"><Link href="/login?retorno=%2Fverificar-email" className="font-medium underline">Entrar na conta</Link></p>}</div>}
        <Button type="button" variant="outline" disabled={reenviando || emCooldown} onClick={acionarReenvio} className="num w-full">{reenviando ? 'Reenviando...' : emCooldown ? `Reenviar e-mail em ${cooldown} s` : 'Reenviar e-mail de verificação'}</Button>
        <div role="status" aria-live="polite" className="num space-y-1 text-sm text-muted-foreground">{avisoReenvio && <p className="rounded-lg bg-success-soft p-3 text-success">{avisoReenvio}</p>}{emCooldown && <p>Aguarde {cooldown} {cooldown === 1 ? 'segundo' : 'segundos'} para solicitar um novo envio.</p>}</div>
      </div>
    </div>
  );
}
