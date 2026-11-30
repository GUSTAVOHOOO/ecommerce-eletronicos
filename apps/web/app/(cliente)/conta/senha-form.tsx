'use client';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import type { z } from 'zod';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { criarAlterarSenhaSchema, tamanhoMinimoSenha, type alterarSenhaSchema, type PapelConta } from '@/lib/schemas/conta';
import { alterarSenha } from './actions';

type Dados = z.input<typeof alterarSenhaSchema>;

function CampoSenha({ id, rotulo, rotuloA11y, autoComplete, ajuda, erro, registro }: {
  id: string; rotulo: string; rotuloA11y: string; autoComplete: string; ajuda?: string; erro?: string; registro: UseFormRegisterReturn;
}) {
  const [visivel, setVisivel] = useState(false);
  const ids = [ajuda && `${id}-ajuda`, erro && `${id}-erro`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">{rotulo}</label>
      <div className="flex items-stretch gap-2">
        <Input id={id} type={visivel ? 'text' : 'password'} autoComplete={autoComplete} aria-invalid={!!erro} aria-describedby={ids} className="flex-1" {...registro} />
        <Button type="button" variant="outline" size="sm" aria-pressed={visivel} aria-label={`${visivel ? 'Ocultar' : 'Mostrar'} ${rotuloA11y}`} onClick={() => setVisivel((atual) => !atual)} className="tap shrink-0 font-medium">
          {visivel ? 'Ocultar' : 'Mostrar'}
        </Button>
      </div>
      {ajuda && <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">{ajuda}</p>}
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
      {errors.root && (
        <div role="alert" className="flex items-start gap-2.5 rounded-lg bg-destructive-soft p-3 text-sm font-medium text-destructive">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} /><p>{errors.root.message}</p>
        </div>
      )}
      {sucesso && (
        <div role="status" aria-live="polite" className="flex items-start gap-2.5 rounded-lg bg-success-soft p-3 text-sm font-medium text-success">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} /><p>{sucesso}</p>
        </div>
      )}
      <CampoSenha id="senhaAtual" rotulo="Senha atual" rotuloA11y="senha atual" autoComplete="current-password" erro={errors.senhaAtual?.message} registro={register('senhaAtual')} />
      <CampoSenha id="novaSenha" rotulo="Nova senha" rotuloA11y="nova senha" autoComplete="new-password" ajuda={`Use de ${minimo} a 64 caracteres.`} erro={errors.novaSenha?.message} registro={register('novaSenha')} />
      <CampoSenha id="confirmacao" rotulo="Confirmar nova senha" rotuloA11y="confirmação da nova senha" autoComplete="new-password" erro={errors.confirmacao?.message} registro={register('confirmacao')} />
      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
        <Button type="submit" disabled={pendente} aria-busy={pendente || undefined}>
          {pendente && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          <span>{pendente ? 'Alterando...' : 'Alterar senha'}</span>
        </Button>
        <Link href="/recuperar-senha" className={buttonVariants({ variant: 'ghost', className: 'text-primary-text hover:bg-primary-soft hover:text-primary-text' })}>
          Esqueci minha senha
        </Link>
      </div>
    </form>
  );
}
