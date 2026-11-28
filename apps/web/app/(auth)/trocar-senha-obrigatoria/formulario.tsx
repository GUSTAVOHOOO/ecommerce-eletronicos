'use client';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { trocaSenhaSchema } from '@/lib/schemas/auth';
import { trocarSenha } from './actions';

type Dados = z.input<typeof trocaSenhaSchema>;
export function FormularioTroca({ retorno }: { retorno?: string }) {
  const [erro, setErro] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Dados>({
    resolver: zodResolver(trocaSenhaSchema),
    mode: 'onBlur',
    defaultValues: { novaSenha: '', confirmacao: '' },
  });
  function enviar(dados: Dados) {
    setErro(undefined);
    iniciar(async () => {
      const resultado = await trocarSenha(dados, retorno);
      if (resultado.erro) setErro(resultado.erro);
      for (const campo of ['novaSenha', 'confirmacao'] as const) {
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
        <label htmlFor="novaSenha" className="font-medium">
          Nova senha
        </label>
        <Input
          id="novaSenha"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.novaSenha}
          aria-describedby={errors.novaSenha ? 'novaSenha-erro' : 'novaSenha-ajuda'}
          {...register('novaSenha')}
        />
        <p id="novaSenha-ajuda" className="text-sm text-muted-foreground">
          Use de 12 a 64 caracteres.
        </p>
        {errors.novaSenha && (
          <p id="novaSenha-erro" className="text-sm text-destructive">
            {errors.novaSenha.message}
          </p>
        )}
      </div>
      <div className="space-y-1">
        <label htmlFor="confirmacao" className="font-medium">
          Confirmar nova senha
        </label>
        <Input
          id="confirmacao"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.confirmacao}
          aria-describedby={errors.confirmacao ? 'confirmacao-erro' : undefined}
          {...register('confirmacao')}
        />
        {errors.confirmacao && (
          <p id="confirmacao-erro" className="text-sm text-destructive">
            {errors.confirmacao.message}
          </p>
        )}
      </div>
      <Button type="submit" disabled={pendente} className="w-full">
        {pendente ? 'Salvando...' : 'Salvar nova senha'}
      </Button>
    </form>
  );
}
