'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { redefinirSenhaSchema, solicitarRecuperacaoSchema } from '@/lib/schemas/auth';
import { redefinirSenha, solicitarRecuperacao } from './actions';

function Campo({ id, rotulo, tipo, autoComplete, ajuda, erro, registro }: { id: string; rotulo: string; tipo: string; autoComplete: string; ajuda?: string; erro?: string; registro: UseFormRegisterReturn }) {
  const ids = [ajuda && `${id}-ajuda`, erro && `${id}-erro`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">{rotulo}</label>
      <Input id={id} type={tipo} autoComplete={autoComplete} aria-invalid={!!erro} aria-describedby={ids} {...registro} />
      {ajuda && <p id={`${id}-ajuda`} className="text-sm text-muted-foreground">{ajuda}</p>}
      {erro && <p id={`${id}-erro`} role="alert" className="text-sm text-destructive">{erro}</p>}
    </div>
  );
}
export function FormularioSolicitacao() {
  const [erro, setErro] = useState<string>();
  const [sucesso, setSucesso] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.input<typeof solicitarRecuperacaoSchema>, unknown, z.output<typeof solicitarRecuperacaoSchema>>({ resolver: zodResolver(solicitarRecuperacaoSchema), mode: 'onBlur', defaultValues: { email: '' } });
  function enviar(dados: z.output<typeof solicitarRecuperacaoSchema>) {
    setErro(undefined);
    setSucesso(undefined);
    iniciar(async () => {
      const res = await solicitarRecuperacao(dados);
      if (res.ok) return setSucesso(res.mensagem);
      if (res.erro) setErro(res.erro);
      const msg = res.errors?.email?.[0];
      if (msg) setError('email', { type: 'server', message: msg }, { shouldFocus: true });
      else if (!res.erro) setErro(MENSAGEM_ERRO_GERAL);
    });
  }
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
      {sucesso && <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success">{sucesso}</p>}
      {erro && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{erro}</p>}
      <Campo id="email" rotulo="E-mail" tipo="email" autoComplete="email" erro={errors.email?.message} registro={register('email')} />
      <Button type="submit" disabled={pendente} className="w-full">{pendente ? 'Enviando...' : 'Enviar link de recuperação'}</Button>
    </form>
  );
}
export function FormularioRedefinicao({ token }: { token: string }) {
  const [erro, setErro] = useState<string>();
  const [tokenInvalido, setTokenInvalido] = useState(false);
  const [pendente, iniciar] = useTransition();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.input<typeof redefinirSenhaSchema>, unknown, z.output<typeof redefinirSenhaSchema>>({ resolver: zodResolver(redefinirSenhaSchema), mode: 'onBlur', defaultValues: { token, novaSenha: '', confirmacao: '' } });
  function enviar(dados: z.output<typeof redefinirSenhaSchema>) {
    setErro(undefined);
    setTokenInvalido(false);
    iniciar(async () => {
      const res = await redefinirSenha(dados);
      if (!res) return;
      if (res.tokenInvalido) setTokenInvalido(true);
      if (res.erro) setErro(res.erro);
      let focou = false;
      for (const campo of ['novaSenha', 'confirmacao'] as const) {
        const msg = res.errors?.[campo]?.[0];
        if (msg) { setError(campo, { type: 'server', message: msg }, { shouldFocus: !focou }); focou = true; }
      }
      if (!res.erro && !focou) setErro(res.errors?.token?.[0] ?? MENSAGEM_ERRO_GERAL);
    });
  }
  const alerta = erro ?? errors.token?.message;
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
      {alerta && (
        <div role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">
          <p>{alerta}</p>
          {(tokenInvalido || errors.token) && <p className="mt-1"><Link href="/recuperar-senha" className="font-medium underline">Solicitar novo link</Link></p>}
        </div>
      )}
      <Campo id="novaSenha" rotulo="Nova senha" tipo="password" autoComplete="new-password" ajuda="Use de 8 a 64 caracteres." erro={errors.novaSenha?.message} registro={register('novaSenha')} />
      <Campo id="confirmacao" rotulo="Confirmar nova senha" tipo="password" autoComplete="new-password" erro={errors.confirmacao?.message} registro={register('confirmacao')} />
      <Button type="submit" disabled={pendente} className="w-full">{pendente ? 'Redefinindo...' : 'Redefinir senha'}</Button>
    </form>
  );
}
