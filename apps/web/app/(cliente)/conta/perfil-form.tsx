'use client';
import { type ReactNode, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { perfilContaSchema } from '@/lib/schemas/conta';
import { atualizarPerfil } from './actions';

type Dados = z.input<typeof perfilContaSchema>;
export function PerfilForm({ nomeInicial, telefoneInicial, children }: { nomeInicial: string; telefoneInicial?: string | null; children?: ReactNode }) {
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
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-5">
      {erro && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-sm font-medium text-destructive">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} /><p>{erro}</p>
        </div>
      )}
      {sucesso && (
        <div role="status" aria-live="polite" className="flex items-start gap-2.5 rounded-lg bg-success-soft p-3 text-sm font-medium text-success">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} /><p>{sucesso}</p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="nome" className="block text-sm font-medium text-foreground">Nome</label>
          <Input
            id="nome" type="text" autoComplete="name"
            aria-invalid={!!errors.nome} aria-describedby={errors.nome ? 'nome-erro' : undefined}
            {...register('nome')}
          />
          {errors.nome && <p id="nome-erro" role="alert" className="text-sm text-destructive">{errors.nome.message}</p>}
        </div>
        <div className="space-y-1.5">
          <label htmlFor="telefone" className="block text-sm font-medium text-foreground">Telefone</label>
          <Input
            id="telefone" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="(11) 99999-9999" className="num"
            aria-invalid={!!errors.telefone} aria-describedby={errors.telefone ? 'telefone-ajuda telefone-erro' : 'telefone-ajuda'}
            {...register('telefone')}
          />
          <p id="telefone-ajuda" className="text-xs text-muted-foreground">Informe DDD e número (10 ou 11 dígitos).</p>
          {errors.telefone && <p id="telefone-erro" role="alert" className="text-sm text-destructive">{errors.telefone.message}</p>}
        </div>
      </div>
      {children}
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="submit" disabled={pendente} aria-busy={pendente || undefined}>
          {pendente && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          <span>{pendente ? 'Salvando...' : 'Salvar alterações'}</span>
        </Button>
      </div>
    </form>
  );
}
