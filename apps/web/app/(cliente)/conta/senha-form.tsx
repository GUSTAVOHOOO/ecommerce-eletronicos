'use client';
import { useMemo, useState, useTransition } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { criarAlterarSenhaSchema, tamanhoMinimoSenha, type alterarSenhaSchema, type PapelConta } from '@/lib/schemas/conta';
import { alterarSenha } from './actions';

type Dados = z.input<typeof alterarSenhaSchema>;

function CampoSenha({ id, rotulo, autoComplete, ajuda, erro, registro }: {
  id: string; rotulo: string; autoComplete: string; ajuda?: string; erro?: string; registro: UseFormRegisterReturn;
}) {
  const ids = [ajuda && `${id}-ajuda`, erro && `${id}-erro`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">{rotulo}</label>
      <Input id={id} type="password" autoComplete={autoComplete} aria-invalid={!!erro} aria-describedby={ids} {...registro} />
      {ajuda && <p id={`${id}-ajuda`} className="text-sm text-muted-foreground">{ajuda}</p>}
      {erro && <p id={`${id}-erro`} role="alert" className="text-sm text-destructive">{erro}</p>}
    </div>
  );
}

export function SenhaForm({ papel = 'CLIENTE' }: { papel?: PapelConta }) {
  const [sucesso, setSucesso] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const minimo = tamanhoMinimoSenha(papel);
  const schema = useMemo(() => criarAlterarSenhaSchema(papel), [papel]);
  const { register, handleSubmit, setError, clearErrors, reset, formState: { errors } } = useForm<Dados>({
    resolver: zodResolver(schema), mode: 'onBlur',
    defaultValues: { senhaAtual: '', novaSenha: '', confirmacao: '' },
  });
  function enviar(dados: Dados) {
    setSucesso(undefined);
    clearErrors('root');
    iniciar(async () => {
      const resultado = await alterarSenha(dados);
      if (resultado.ok) {
        reset();
        return setSucesso(resultado.mensagem ?? 'Senha alterada com sucesso. Sua sessão atual foi mantida.');
      }
      let focou = false;
      for (const campo of ['senhaAtual', 'novaSenha', 'confirmacao'] as const) {
        const mensagem = resultado.errors?.[campo]?.[0];
        if (mensagem) { setError(campo, { type: 'server', message: mensagem }, { shouldFocus: !focou }); focou = true; }
      }
      if (resultado.erro || !focou) setError('root', { type: 'server', message: resultado.erro ?? MENSAGEM_ERRO_GERAL });
    });
  }
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
      {errors.root && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{errors.root.message}</p>}
      {sucesso && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm text-success">{sucesso}</p>}
      <CampoSenha id="senhaAtual" rotulo="Senha atual" autoComplete="current-password" erro={errors.senhaAtual?.message} registro={register('senhaAtual')} />
      <CampoSenha id="novaSenha" rotulo="Nova senha" autoComplete="new-password" ajuda={`Use de ${minimo} a 64 caracteres.`} erro={errors.novaSenha?.message} registro={register('novaSenha')} />
      <CampoSenha id="confirmacao" rotulo="Confirmar nova senha" autoComplete="new-password" erro={errors.confirmacao?.message} registro={register('confirmacao')} />
      <Button type="submit" disabled={pendente}>{pendente ? 'Alterando...' : 'Alterar senha'}</Button>
    </form>
  );
}
