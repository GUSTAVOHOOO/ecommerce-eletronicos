'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { emailSchema, redefinicaoSchema } from '@/lib/schemas/cadastro-recuperacao';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { solicitarRecuperacao, redefinirSenha } from './actions';
export function Solicitar() {
  const [erro, setErro] = useState<string>();
  const [ok, setOk] = useState(false);
  const [pendente, iniciar] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<z.input<typeof emailSchema>>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: '' },
    mode: 'onBlur',
  });
  return (
    <div className="space-y-4">
      {ok ? (
        <p role="status">
          Se houver uma conta ativa com este e-mail, enviaremos um link para redefinir sua senha.
        </p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit((dados) => {
            setErro(undefined);
            iniciar(async () => {
              const r = await solicitarRecuperacao(dados);
              if (r.ok) setOk(true);
              if (r.erro) setErro(r.erro);
              if (r.errors?.email?.[0])
                setError('email', { message: r.errors.email[0] }, { shouldFocus: true });
            });
          })}
        >
          {erro && (
            <p role="alert" className="text-destructive">
              {erro}
            </p>
          )}
          <div className="space-y-1">
            <label htmlFor="email" className="font-medium">
              E-mail
            </label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-erro' : undefined}
              {...register('email')}
            />
            {errors.email && (
              <p id="email-erro" className="text-sm text-destructive">
                {errors.email.message}
              </p>
            )}
          </div>
          <Button type="submit" disabled={pendente} className="w-full">
            {pendente ? 'Enviando...' : 'Enviar link'}
          </Button>
        </form>
      )}
      <Link href="/login" className="text-sm text-primary-text underline">
        Voltar para entrar
      </Link>
    </div>
  );
}
export function Redefinir({ token }: { token: string }) {
  const [erro, setErro] = useState<string>();
  const [ok, setOk] = useState(false);
  const [pendente, iniciar] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<z.input<typeof redefinicaoSchema>, unknown, z.output<typeof redefinicaoSchema>>({
    resolver: zodResolver(redefinicaoSchema),
    defaultValues: { token, novaSenha: '', confirmacao: '' },
    mode: 'onBlur',
  });
  return (
    <div className="space-y-4">
      {ok ? (
        <p role="status">Senha redefinida. Entre novamente com sua nova senha.</p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit(
            (dados) => {
              setErro(undefined);
              iniciar(async () => {
                const r = await redefinirSenha(dados);
                if (r.ok) setOk(true);
                if (r.erro) setErro(r.erro);
                if (r.errors?.token?.[0]) setErro(r.errors.token[0]);
                for (const campo of ['novaSenha', 'confirmacao'] as const) {
                  const msg = r.errors?.[campo]?.[0];
                  if (msg) setError(campo, { message: msg }, { shouldFocus: true });
                }
              });
            },
            (invalidos) => {
              if (invalidos.token) setErro('Este link é inválido ou expirou.');
            },
          )}
        >
          {erro && (
            <p role="alert" className="text-destructive">
              {erro}
            </p>
          )}
          {(['novaSenha', 'confirmacao'] as const).map((campo) => (
            <div className="space-y-1" key={campo}>
              <label htmlFor={campo} className="font-medium">
                {campo === 'novaSenha' ? 'Nova senha' : 'Confirme a nova senha'}
              </label>
              <Input
                id={campo}
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors[campo]}
                aria-describedby={errors[campo] ? `${campo}-erro` : undefined}
                {...register(campo)}
              />
              {errors[campo] && (
                <p id={`${campo}-erro`} className="text-sm text-destructive">
                  {errors[campo]?.message}
                </p>
              )}
            </div>
          ))}
          <p className="text-sm text-muted-foreground">Use de 8 a 64 caracteres.</p>
          <Button type="submit" disabled={pendente} className="w-full">
            {pendente ? 'Salvando...' : 'Redefinir senha'}
          </Button>
        </form>
      )}
      <p className="text-sm">
        <Link href="/recuperar-senha" className="text-primary-text underline">
          Solicitar novo link
        </Link>{' '}
        ·{' '}
        <Link href="/login" className="text-primary-text underline">
          Entrar
        </Link>
      </p>
    </div>
  );
}
