'use client';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { cadastroSchema } from '@/lib/schemas/cadastro-recuperacao';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cadastrar } from './actions';
type Dados = z.input<typeof cadastroSchema>;
export function FormularioCadastro() {
  const [erro, setErro] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Dados, unknown, z.output<typeof cadastroSchema>>({
    resolver: zodResolver(cadastroSchema),
    mode: 'onBlur',
    defaultValues: {
      nome: '',
      cpf: '',
      email: '',
      telefone: '',
      senha: '',
      confirmacao: '',
      consentimentoMarketing: false,
    },
  });
  const campos = [
    ['nome', 'Nome completo', 'text', 'name'],
    ['cpf', 'CPF', 'text', 'off'],
    ['email', 'E-mail', 'email', 'email'],
    ['telefone', 'Telefone com DDD', 'tel', 'tel'],
    ['senha', 'Senha', 'password', 'new-password'],
    ['confirmacao', 'Confirme a senha', 'password', 'new-password'],
  ] as const;
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={handleSubmit((dados) => {
        setErro(undefined);
        iniciar(async () => {
          const r = await cadastrar(dados);
          if (r.erro) setErro(r.erro);
          for (const campo of campos) {
            const msg = r.errors?.[campo[0]]?.[0];
            if (msg) setError(campo[0], { message: msg }, { shouldFocus: true });
          }
        });
      })}
    >
      {erro && (
        <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">
          {erro}
        </p>
      )}
      {campos.map(([id, label, tipo, auto]) => (
        <div className="space-y-1" key={id}>
          <label htmlFor={id} className="font-medium">
            {label}
          </label>
          <Input
            id={id}
            type={tipo}
            autoComplete={auto}
            aria-invalid={!!errors[id]}
            aria-describedby={errors[id] ? `${id}-erro` : undefined}
            {...register(id)}
          />
          {errors[id] && (
            <p id={`${id}-erro`} className="text-sm text-destructive">
              {errors[id]?.message}
            </p>
          )}
        </div>
      ))}
      <p className="text-sm text-muted-foreground">A senha deve ter de 8 a 64 caracteres.</p>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" {...register('consentimentoMarketing')} /> Quero
        receber novidades e ofertas por e-mail.
      </label>
      <Button type="submit" disabled={pendente} className="w-full">
        {pendente ? 'Criando conta...' : 'Criar conta'}
      </Button>
    </form>
  );
}
