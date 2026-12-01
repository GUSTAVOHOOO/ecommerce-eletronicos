'use client';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import type { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';
import { cadastroSchema } from '@/lib/schemas/auth';
import { cadastrar } from './actions';

type Entrada = z.input<typeof cadastroSchema>;
type Saida = z.output<typeof cadastroSchema>;

const CAMPOS_ERRO = ['nome', 'cpf', 'telefone', 'email', 'senha'] as const;
const LARGURAS_SENHA = ['w-0', 'w-1/8', 'w-2/8', 'w-3/8', 'w-4/8', 'w-5/8', 'w-6/8', 'w-7/8', 'w-full'] as const;

function mascaraCpf(valor: string): string {
  const d = valor.replace(/\D/g, '').slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2');
}

function mascaraTelefone(valor: string): string {
  const d = valor.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function FormularioCadastro({ retorno }: { retorno?: string }) {
  const [erro, setErro] = useState<string>();
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [pendente, iniciar] = useTransition();
  const { register, handleSubmit, control, setError, formState: { errors } } = useForm<Entrada, unknown, Saida>({
    resolver: zodResolver(cadastroSchema),
    mode: 'onBlur',
    reValidateMode: 'onChange',
    defaultValues: { nome: '', cpf: '', email: '', telefone: '', senha: '', consentimentoMarketing: false },
  });

  const senhaAtual = useWatch({ control, name: 'senha' }) ?? '';
  const tamanhoSenha = senhaAtual.normalize('NFC').length;
  const larguraBarra = LARGURAS_SENHA[Math.min(tamanhoSenha, 8)] ?? 'w-full';
  const corBarra = tamanhoSenha > 64 ? 'bg-destructive' : tamanhoSenha >= 8 ? 'bg-success' : 'bg-primary';
  const regCpf = register('cpf');
  const regTelefone = register('telefone');

  function enviar(dados: Saida) {
    setErro(undefined);
    iniciar(async () => {
      const resultado = await cadastrar(dados, retorno);
      if (!resultado) return;
      if (resultado.erro) setErro(resultado.erro);
      let aplicou = false;
      for (const nome of CAMPOS_ERRO) {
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
        <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">
          <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2} />
          <div className="space-y-1">
            <p className="font-medium">{erro}</p>
            <p className="text-xs">Se você já possui conta na loja, use a recuperação de acesso.</p>
            <Link href="/recuperar-senha" className="tap inline-flex items-center rounded-md px-2 text-xs font-semibold text-destructive underline underline-offset-4 hover:bg-card/50">
              Recuperar acesso
            </Link>
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="nome" className="block text-sm font-medium text-foreground">Nome completo</label>
        <Input id="nome" type="text" autoComplete="name" placeholder="Ex.: Mariana Alves Ferreira" aria-invalid={!!errors.nome} aria-describedby={errors.nome ? 'nome-erro' : undefined} {...register('nome')} />
        {errors.nome && <p id="nome-erro" role="alert" className="text-sm font-medium text-destructive">{errors.nome.message}</p>}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="cpf" className="block text-sm font-medium text-foreground">CPF</label>
          <Input
            id="cpf" type="text" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" className="code"
            aria-invalid={!!errors.cpf} aria-describedby={errors.cpf ? 'cpf-ajuda cpf-erro' : 'cpf-ajuda'}
            {...regCpf}
            onChange={(e) => { e.target.value = mascaraCpf(e.target.value); void regCpf.onChange(e); }}
          />
          <p id="cpf-ajuda" className="text-xs text-muted-foreground">Usado para emissão fiscal do pedido.</p>
          {errors.cpf && <p id="cpf-erro" role="alert" className="text-sm font-medium text-destructive">{errors.cpf.message}</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="telefone" className="block text-sm font-medium text-foreground">Telefone</label>
          <Input
            id="telefone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={15} placeholder="(11) 99999-9999" className="num"
            aria-invalid={!!errors.telefone} aria-describedby={errors.telefone ? 'telefone-ajuda telefone-erro' : 'telefone-ajuda'}
            {...regTelefone}
            onChange={(e) => { e.target.value = mascaraTelefone(e.target.value); void regTelefone.onChange(e); }}
          />
          <p id="telefone-ajuda" className="text-xs text-muted-foreground">10 ou 11 dígitos com DDD.</p>
          {errors.telefone && <p id="telefone-erro" role="alert" className="text-sm font-medium text-destructive">{errors.telefone.message}</p>}
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-medium text-foreground">E-mail</label>
        <Input
          id="email" type="email" autoComplete="email" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder="voce@exemplo.com.br"
          aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-erro' : undefined} {...register('email')}
        />
        {errors.email && <p id="email-erro" role="alert" className="text-sm font-medium text-destructive">{errors.email.message}</p>}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="senha" className="block text-sm font-medium text-foreground">Senha</label>
          <span className="num text-xs font-medium text-muted-foreground">{tamanhoSenha} / 8 mínimo (máx. 64)</span>
        </div>
        <div className="relative">
          <Input
            id="senha" type={mostrarSenha ? 'text' : 'password'} autoComplete="new-password" placeholder="Crie uma senha de 8 a 64 caracteres" className="pr-14"
            aria-invalid={!!errors.senha} aria-describedby={errors.senha ? 'senha-ajuda senha-erro' : 'senha-ajuda'} {...register('senha')}
          />
          <button
            type="button" aria-pressed={mostrarSenha} onClick={() => setMostrarSenha((atual) => !atual)}
            className="tap absolute right-0 top-0 inline-flex items-center justify-center rounded-r-lg px-3 text-muted-foreground transition-colors duration-[120ms] ease-snappy hover:text-foreground"
          >
            <span className="sr-only">{mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}</span>
            {mostrarSenha ? <EyeOff aria-hidden="true" className="size-5" strokeWidth={1.75} /> : <Eye aria-hidden="true" className="size-5" strokeWidth={1.75} />}
          </button>
        </div>
        <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className={`h-full rounded-full transition-colors duration-[120ms] ease-snappy ${larguraBarra} ${corBarra}`} />
        </div>
        <p id="senha-ajuda" className="text-xs text-muted-foreground">Use de 8 a 64 caracteres (frases e espaços são aceitos). Senhas vazadas são recusadas.</p>
        {errors.senha && <p id="senha-erro" role="alert" className="text-sm font-medium text-destructive">{errors.senha.message}</p>}
      </div>

      <div className="rounded-lg border border-border bg-background p-3">
        <label htmlFor="consentimentoMarketing" className="tap flex cursor-pointer items-start gap-3 text-sm text-foreground">
          <input id="consentimentoMarketing" type="checkbox" className="mt-0.5 size-6 shrink-0 rounded-sm border border-input accent-primary" {...register('consentimentoMarketing')} />
          <span className="leading-snug">
            <span className="font-medium">Aceito receber novidades e comunicações de marketing por e-mail (opcional).</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">Desmarcado por padrão (LGPD art. 8º). Você pode alterar ou revogar em Minha conta a qualquer momento.</span>
          </span>
        </label>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Seus dados cadastrais são usados para criar sua conta, processar pedidos e cumprir obrigações fiscais. Você pode exportar seus dados ou solicitar a exclusão da conta em Minha conta.
      </p>

      <Button type="submit" disabled={pendente} aria-busy={pendente || undefined} className="w-full">
        {pendente && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
        <span>{pendente ? 'Criando conta...' : 'Criar conta'}</span>
      </Button>
    </form>
  );
}
