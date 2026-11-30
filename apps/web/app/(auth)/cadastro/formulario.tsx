'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { cadastroSchema } from '@/lib/schemas/auth';
import { cadastrar, type CampoCadastro } from './actions';

type Entrada = z.input<typeof cadastroSchema>;
type Saida = z.output<typeof cadastroSchema>;
type Campo = { nome: Exclude<CampoCadastro, 'consentimentoMarketing'>; rotulo: string; tipo: string; autoComplete?: string; inputMode?: 'numeric'; placeholder?: string; ajuda?: string; classe?: string };

const CAMPOS: readonly Campo[] = [
  { nome: 'nome', rotulo: 'Nome completo', tipo: 'text', autoComplete: 'name' },
  { nome: 'cpf', rotulo: 'CPF', tipo: 'text', inputMode: 'numeric', placeholder: '000.000.000-00', classe: 'code' },
  { nome: 'email', rotulo: 'E-mail', tipo: 'email', autoComplete: 'email' },
  { nome: 'telefone', rotulo: 'Telefone', tipo: 'tel', inputMode: 'numeric', autoComplete: 'tel-national', placeholder: '(11) 99999-9999' },
  { nome: 'senha', rotulo: 'Senha', tipo: 'password', autoComplete: 'new-password', ajuda: 'Use de 8 a 64 caracteres.' },
];

export function FormularioCadastro({ retorno }: { retorno?: string }) {
  const [erro, setErro] = useState<string>();
  const [pendente, iniciar] = useTransition();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<Entrada, unknown, Saida>({
    resolver: zodResolver(cadastroSchema),
    mode: 'onBlur',
    defaultValues: { nome: '', cpf: '', email: '', telefone: '', senha: '', consentimentoMarketing: false },
  });

  function enviar(dados: Saida) {
    setErro(undefined);
    iniciar(async () => {
      const resultado = await cadastrar(dados, retorno);
      if (!resultado) return;
      if (resultado.erro) setErro(resultado.erro);
      let aplicou = false;
      for (const { nome } of CAMPOS) {
        const mensagem = resultado.errors?.[nome]?.[0];
        if (mensagem) {
          setError(nome, { message: mensagem }, { shouldFocus: !aplicou });
          aplicou = true;
        }
      }
      if (!resultado.erro && !aplicou) setErro(MENSAGEM_ERRO_GERAL);
    });
  }

  return (
    <form onSubmit={handleSubmit(enviar)} noValidate className="space-y-4">
      {erro && (
        <div role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">
          <p>{erro}</p>
          <p className="mt-1"><Link href="/recuperar-senha" className="font-medium underline">Recuperar acesso</Link></p>
        </div>
      )}
      {CAMPOS.map((campo) => {
        const erroCampo = errors[campo.nome];
        const ids = [campo.ajuda ? `${campo.nome}-ajuda` : null, erroCampo ? `${campo.nome}-erro` : null].filter(Boolean);
        return (
          <div key={campo.nome} className="space-y-1">
            <label htmlFor={campo.nome} className="block text-sm font-medium">{campo.rotulo}</label>
            <Input id={campo.nome} type={campo.tipo} inputMode={campo.inputMode} autoComplete={campo.autoComplete} placeholder={campo.placeholder} className={campo.classe} aria-invalid={!!erroCampo} aria-describedby={ids.length > 0 ? ids.join(' ') : undefined} {...register(campo.nome)} />
            {campo.ajuda && <p id={`${campo.nome}-ajuda`} className="text-sm text-muted-foreground">{campo.ajuda}</p>}
            {erroCampo && <p id={`${campo.nome}-erro`} role="alert" className="text-sm text-destructive">{erroCampo.message}</p>}
          </div>
        );
      })}
      <label htmlFor="consentimentoMarketing" className="tap flex cursor-pointer items-start gap-3 rounded-lg py-2 text-sm text-foreground">
        <input id="consentimentoMarketing" type="checkbox" className="mt-0.5 size-5 shrink-0 rounded-sm border border-input accent-primary" {...register('consentimentoMarketing')} />
        <span>Aceito receber novidades e comunicações de marketing por e-mail (opcional).</span>
      </label>
      <Button type="submit" disabled={pendente} className="w-full">{pendente ? 'Criando conta...' : 'Criar conta'}</Button>
    </form>
  );
}
