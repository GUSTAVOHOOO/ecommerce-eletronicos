'use client';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loginSchema } from '@/lib/schemas/auth';
import { entrar } from './actions';

type Dados = z.input<typeof loginSchema>;
export function FormularioLogin({ retorno }: { retorno?: string }) {
  const [erro, setErro] = useState<string>();
  const [mostrarSenha, setMostrarSenha] = useState(false);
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
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          <p className="font-medium">{erro}</p>
        </div>
      )}
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-medium text-foreground">
          E-mail
        </label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="voce@exemplo.com.br"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? 'email-erro' : undefined}
          {...register('email')}
        />
        {errors.email && (
          <p id="email-erro" role="alert" className="text-sm font-medium text-destructive">
            {errors.email.message}
          </p>
        )}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="senha" className="block text-sm font-medium text-foreground">
          Senha
        </label>
        <div className="relative">
          <Input
            id="senha"
            type={mostrarSenha ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Digite sua senha"
            className="pr-14"
            aria-invalid={!!errors.senha}
            aria-describedby={errors.senha ? 'senha-erro' : undefined}
            {...register('senha')}
          />
          <button
            type="button"
            aria-pressed={mostrarSenha}
            onClick={() => setMostrarSenha((atual) => !atual)}
            className="tap absolute right-0 top-0 inline-flex items-center justify-center rounded-r-lg px-3 text-muted-foreground transition-colors duration-[120ms] ease-snappy hover:text-foreground"
          >
            <span className="sr-only">{mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}</span>
            {mostrarSenha ? <EyeOff aria-hidden="true" className="size-5" strokeWidth={1.75} /> : <Eye aria-hidden="true" className="size-5" strokeWidth={1.75} />}
          </button>
        </div>
        {errors.senha && (
          <p id="senha-erro" role="alert" className="text-sm font-medium text-destructive">
            {errors.senha.message}
          </p>
        )}
      </div>
      <Button type="submit" disabled={pendente} aria-busy={pendente || undefined} className="w-full">
        {pendente && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
        <span>{pendente ? 'Entrando...' : 'Entrar'}</span>
      </Button>
    </form>
  );
}
