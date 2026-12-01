'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import type { z } from 'zod';
import { SenhaAviso } from '@/components/auth/SenhaAviso';
import { SenhaCampo } from '@/components/auth/SenhaCampo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { redefinirSenhaSchema, solicitarRecuperacaoSchema } from '@/lib/schemas/auth';
import { redefinirSenha, solicitarRecuperacao } from './actions';

export function FormularioSolicitacao() {
  const [erro, setErro] = useState<string>();
  const [sucesso, setSucesso] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.input<typeof solicitarRecuperacaoSchema>, unknown, z.output<typeof solicitarRecuperacaoSchema>>({ resolver: zodResolver(solicitarRecuperacaoSchema), mode: 'onBlur', defaultValues: { email: '' } });
  function enviar(dados: z.output<typeof solicitarRecuperacaoSchema>) {
    setErro(undefined); setSucesso(undefined);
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
      {sucesso && (
        <SenhaAviso tipo="sucesso">
          <p className="font-semibold">{sucesso}</p>
          <p className="mt-1 text-xs">O link vale por 30 minutos e pode ser usado apenas uma vez. Por segurança, exibimos a mesma resposta mesmo que o e-mail não esteja cadastrado.</p>
        </SenhaAviso>
      )}
      {erro && <SenhaAviso tipo="erro"><p className="font-medium">{erro}</p></SenhaAviso>}
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-medium text-foreground">E-mail</label>
        <Input id="email" type="email" autoComplete="email" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder="voce@exemplo.com.br" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-ajuda email-erro' : 'email-ajuda'} {...register('email')} />
        <p id="email-ajuda" className="text-xs text-muted-foreground">Até 3 solicitações a cada 15 minutos por e-mail.</p>
        {errors.email?.message && <p id="email-erro" role="alert" className="text-sm font-medium text-destructive">{errors.email.message}</p>}
      </div>
      <Button type="submit" disabled={pendente} aria-busy={pendente || undefined} className="w-full">{pendente && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}<span>{pendente ? 'Enviando...' : 'Enviar link de recuperação'}</span></Button>
    </form>
  );
}
export function FormularioRedefinicao({ token }: { token: string }) {
  const [erro, setErro] = useState<string>();
  const [tokenInvalido, setTokenInvalido] = useState(false);
  const [pendente, iniciar] = useTransition();
  const { control, register, handleSubmit, setError, formState: { errors } } = useForm<z.input<typeof redefinirSenhaSchema>, unknown, z.output<typeof redefinirSenhaSchema>>({ resolver: zodResolver(redefinirSenhaSchema), mode: 'onBlur', defaultValues: { token, novaSenha: '', confirmacao: '' } });
  const novaSenha = useWatch({ control, name: 'novaSenha' }) ?? '';
  function enviar(dados: z.output<typeof redefinirSenhaSchema>) {
    setErro(undefined); setTokenInvalido(false);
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
        <SenhaAviso tipo="erro">
          <p className="font-medium">{alerta}</p>
          {(tokenInvalido || errors.token) && <Link href="/recuperar-senha" className="tap mt-1 inline-flex items-center rounded-md px-2 text-xs font-semibold text-destructive underline underline-offset-4 hover:bg-card/50">Solicitar novo link</Link>}
        </SenhaAviso>
      )}
      <SenhaCampo id="novaSenha" rotulo="Nova senha" rotuloAlternar="nova senha" placeholder="Digite sua nova senha" minimo={8} valor={novaSenha} ajuda="Use de 8 a 64 caracteres (12 a 64 para contas internas). Senhas vazadas são recusadas." erro={errors.novaSenha?.message} registro={register('novaSenha')} />
      <SenhaCampo id="confirmacao" rotulo="Confirmar nova senha" rotuloAlternar="confirmação da nova senha" placeholder="Repita a nova senha" erro={errors.confirmacao?.message} registro={register('confirmacao')} />
      <Button type="submit" disabled={pendente} aria-busy={pendente || undefined} className="w-full">{pendente && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}<span>{pendente ? 'Redefinindo...' : 'Redefinir senha'}</span></Button>
    </form>
  );
}
