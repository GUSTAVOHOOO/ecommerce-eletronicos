'use client';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { perfilContaSchema } from '@/lib/schemas/conta';
import { atualizarPerfil } from './actions';

type Dados = z.input<typeof perfilContaSchema>;
export function PerfilForm({ nomeInicial, telefoneInicial }: { nomeInicial: string; telefoneInicial?: string | null }) {
  const [erro, setErro] = useState<string>();
  const [sucesso, setSucesso] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<Dados>({
    resolver: zodResolver(perfilContaSchema),
    mode: 'onBlur',
    defaultValues: { nome: nomeInicial, telefone: telefoneInicial ?? '' },
  });
  function enviar(dados: Dados) {
    setErro(undefined);
    setSucesso(undefined);
    iniciar(async () => {
      const resultado = await atualizarPerfil(dados);
      if (resultado.ok) return setSucesso(resultado.mensagem ?? 'Dados da conta atualizados com sucesso.');
      if (resultado.erro) setErro(resultado.erro);
      for (const campo of ['nome', 'telefone'] as const) {
        const mensagem = resultado.errors?.[campo]?.[0];
        if (mensagem) setError(campo, { message: mensagem }, { shouldFocus: true });
      }
    });
  }
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
      {erro && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{erro}</p>}
      {sucesso && (
        <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm text-success">{sucesso}</p>
      )}
      <div className="space-y-1">
        <label htmlFor="nome" className="font-medium">Nome</label>
        <Input
          id="nome" type="text" autoComplete="name"
          aria-invalid={!!errors.nome} aria-describedby={errors.nome ? 'nome-erro' : undefined}
          {...register('nome')}
        />
        {errors.nome && <p id="nome-erro" role="alert" className="text-sm text-destructive">{errors.nome.message}</p>}
      </div>
      <div className="space-y-1">
        <label htmlFor="telefone" className="font-medium">Telefone</label>
        <Input
          id="telefone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="(11) 99999-9999"
          aria-invalid={!!errors.telefone} aria-describedby={errors.telefone ? 'telefone-erro' : 'telefone-ajuda'}
          {...register('telefone')}
        />
        <p id="telefone-ajuda" className="text-sm text-muted-foreground">Informe DDD e número (10 ou 11 dígitos).</p>
        {errors.telefone && <p id="telefone-erro" role="alert" className="text-sm text-destructive">{errors.telefone.message}</p>}
      </div>
      <Button type="submit" disabled={pendente}>{pendente ? 'Salvando...' : 'Salvar alterações'}</Button>
    </form>
  );
}
