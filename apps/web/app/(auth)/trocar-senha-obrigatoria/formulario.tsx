'use client';
import { useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import type { z } from 'zod';
import { SenhaAviso } from '@/components/auth/SenhaAviso';
import { SenhaCampo } from '@/components/auth/SenhaCampo';
import { Button } from '@/components/ui/button';
import { trocaSenhaSchema } from '@/lib/schemas/auth';
import { trocarSenha } from './actions';

type Dados = z.input<typeof trocaSenhaSchema>;
export function FormularioTroca({ retorno }: { retorno?: string }) {
  const [erro, setErro] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const { control, register, handleSubmit, setError, formState: { errors } } = useForm<Dados>({ resolver: zodResolver(trocaSenhaSchema), mode: 'onBlur', defaultValues: { novaSenha: '', confirmacao: '' } });
  const novaSenha = useWatch({ control, name: 'novaSenha' }) ?? '';
  function enviar(dados: Dados) {
    setErro(undefined);
    iniciar(async () => {
      const resultado = await trocarSenha(dados, retorno);
      if (!resultado) return;
      if (resultado.erro) setErro(resultado.erro);
      let focou = false;
      for (const campo of ['novaSenha', 'confirmacao'] as const) {
        const mensagem = resultado.errors?.[campo]?.[0];
        if (mensagem) { setError(campo, { message: mensagem }, { shouldFocus: !focou }); focou = true; }
      }
    });
  }
  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
      {erro && <SenhaAviso tipo="erro"><p className="font-medium">{erro}</p></SenhaAviso>}
      <SenhaCampo id="novaSenha" rotulo="Nova senha" rotuloAlternar="nova senha" placeholder="Crie uma senha de 12 a 64 caracteres" minimo={12} valor={novaSenha} ajuda="Use de 12 a 64 caracteres. Senhas vazadas são recusadas." erro={errors.novaSenha?.message} registro={register('novaSenha')} />
      <SenhaCampo id="confirmacao" rotulo="Confirmar nova senha" rotuloAlternar="confirmação da nova senha" placeholder="Repita a nova senha" erro={errors.confirmacao?.message} registro={register('confirmacao')} />
      <Button type="submit" disabled={pendente} aria-busy={pendente || undefined} className="w-full">{pendente && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}<span>{pendente ? 'Salvando...' : 'Salvar nova senha'}</span></Button>
    </form>
  );
}
