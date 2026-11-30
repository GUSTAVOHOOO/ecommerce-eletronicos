'use client';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loginSchema } from '@/lib/schemas/auth';
import { entrar } from './actions';

type Dados = z.input<typeof loginSchema>;
export function FormularioLogin({ retorno }: { retorno?: string }) {
  const [erro, setErro] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Dados>({
    resolver: zodResolver(loginSchema),
    mode: 'onBlur',
    defaultValues: { email: '', senha: '' },
  });
  function enviar(dados: Dados) {
    setErro(undefined);
    iniciar(async () => {
      const resultado = await entrar(dados, retorno);
      if (resultado.erro) setErro(resultado.erro);
      for (const campo of ['email', 'senha'] as const) {
        const mensagem = resultado.errors?.[campo]?.[0];
        if (mensagem) setError(campo, { message: mensagem }, { shouldFocus: true });
      }
    });
  }
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
      {erro && (
        <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">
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
          autoComplete="username"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'email-erro' : undefined}
          {...register('email')}
        />
        {errors.email && (
          <p id="email-erro" role="alert" className="text-sm text-destructive">
            {errors.email.message}
          </p>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor="senha" className="font-medium">
          Senha
        </label>
        <Input
          id="senha"
          type="password"
          autoComplete="current-password"
          aria-invalid={!!errors.senha}
          aria-describedby={errors.senha ? 'senha-erro' : undefined}
          {...register('senha')}
        />
        {errors.senha && (
          <p id="senha-erro" role="alert" className="text-sm text-destructive">
            {errors.senha.message}
          </p>
        )}
      </div>
      <Button type="submit" disabled={pendente} className="w-full">
        {pendente ? 'Entrando...' : 'Entrar'}
      </Button>
    </form>
  );
}
