'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, RefreshCw } from 'lucide-react';
import type { z } from 'zod';
import { SenhaAviso } from '@/components/auth/SenhaAviso';
import { Badge } from '@/components/ui/badge';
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
      <SenhaAviso tipo="sucesso">
        <p className="font-semibold">{confirmado}</p>
        <p className="mt-0.5">Sua conta está liberada para finalizar pedidos.</p>
      </SenhaAviso>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Link href="/conta" className="tap inline-flex flex-1 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-[120ms] ease-snappy hover:bg-primary-hover">Ir para minha conta</Link>
        <Link href="/" className="tap inline-flex flex-1 items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground transition-colors duration-[120ms] ease-snappy hover:bg-muted">Voltar à loja</Link>
      </div>
    </div>
  );
  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        {errors.root?.message && <SenhaAviso tipo="erro"><p className="font-medium">{errors.root.message}</p>{tokenExpirado && <p className="mt-0.5 text-xs">Solicite um novo e-mail de verificação abaixo.</p>}</SenhaAviso>}
        <div className="space-y-1.5">
          <label htmlFor="token" className="block text-sm font-medium text-foreground">Código de verificação</label>
          <Input id="token" type="text" autoComplete="off" spellCheck={false} placeholder="Cole o código ou token recebido por e-mail" className="code" aria-invalid={!!errors.token} aria-describedby={errors.token ? 'token-ajuda token-erro' : 'token-ajuda'} {...register('token')} />
          <p id="token-ajuda" className="text-xs text-muted-foreground">Link ou código de uso único com validade de 24 horas.</p>
          {errors.token?.message && <p id="token-erro" role="alert" className="text-sm font-medium text-destructive">{errors.token.message}</p>}
        </div>
        <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting || undefined} className="w-full">{isSubmitting && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}<span>{isSubmitting ? 'Confirmando...' : 'Confirmar e-mail'}</span></Button>
      </form>
      <div className="space-y-3 border-t border-border pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-foreground">Não recebeu o e-mail ou o link expirou?</p>
          <Badge variant="secondary" className="num">Limite: 1 envio a cada 60 s</Badge>
        </div>
        {erroReenvio && <SenhaAviso tipo="erro"><p className="font-medium">{erroReenvio}</p>{exigirLogin && <Link href="/login?retorno=%2Fverificar-email" className="tap mt-1 inline-flex items-center rounded-md px-2 text-xs font-semibold text-destructive underline underline-offset-4 hover:bg-card/50">Entrar na conta</Link>}</SenhaAviso>}
        <Button type="button" variant="outline" disabled={reenviando || emCooldown} aria-busy={reenviando || undefined} onClick={acionarReenvio} className="num w-full">
          {reenviando ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <RefreshCw aria-hidden="true" className="size-4 shrink-0" strokeWidth={2} />}
          <span>{reenviando ? 'Reenviando...' : emCooldown ? `Reenviar e-mail em ${cooldown} s` : 'Reenviar e-mail de verificação'}</span>
        </Button>
        <div role="status" aria-live="polite" className="num space-y-2 text-sm text-muted-foreground">
          {avisoReenvio && <SenhaAviso tipo="sucesso" semRole><p className="font-medium">{avisoReenvio}</p></SenhaAviso>}
          {emCooldown && <p className="text-xs text-muted-foreground">Aguarde <span className="font-semibold text-foreground">{cooldown}</span> {cooldown === 1 ? 'segundo' : 'segundos'} para solicitar um novo envio.</p>}
        </div>
      </div>
    </div>
  );
}
