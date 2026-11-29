'use client';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { contaSchema, senhaSchema } from '@/lib/schemas/conta-enderecos';
import { atualizarConta, alterarSenha } from './actions';

type Conta = { nome: string; telefone: string; consentimentoMarketing: boolean };
type Senha = { senhaAtual: string; novaSenha: string; confirmacao: string };
export function FormulariosConta({
  nome,
  telefone,
  consentimentoMarketing,
  papel,
}: {
  nome: string;
  telefone: string | null;
  consentimentoMarketing: boolean;
  papel: string;
}) {
  const [mensagem, setMensagem] = useState('');
  const [mensagemSenha, setMensagemSenha] = useState('');
  const [pendente, iniciar] = useTransition();
  const [senhaPendente, iniciarSenha] = useTransition();
  const conta = useForm<Conta>({
    resolver: zodResolver(contaSchema),
    mode: 'onBlur',
    defaultValues: {
      nome,
      telefone: telefone ?? '',
      consentimentoMarketing: !!consentimentoMarketing,
    },
  });
  const senha = useForm<Senha>({
    resolver: zodResolver(senhaSchema(papel === 'CLIENTE' ? 8 : 12)),
    mode: 'onBlur',
    defaultValues: { senhaAtual: '', novaSenha: '', confirmacao: '' },
  });
  return (
    <div className="space-y-8">
      <form
        noValidate
        onSubmit={conta.handleSubmit((d) => {
          setMensagem('');
          iniciar(async () => {
            const r = await atualizarConta(d);
            if ('sucesso' in r && r.sucesso) setMensagem('Dados atualizados.');
            else {
              if ('erro' in r && r.erro) setMensagem(r.erro);
              let foco = true;
              for (const campo of ['nome', 'telefone', 'consentimentoMarketing'] as const) {
                const msg = r.errors?.[campo]?.[0];
                if (msg) {
                  conta.setError(campo, { message: msg }, { shouldFocus: foco });
                  foco = false;
                }
              }
            }
          });
        })}
        className="space-y-4"
      >
        <h2 className="text-xl font-semibold">Editar dados</h2>
        {mensagem && <p role="status">{mensagem}</p>}
        {(['nome', 'telefone'] as const).map((campo) => (
          <div key={campo} className="space-y-1">
            <label htmlFor={'conta-' + campo}>
              {campo === 'nome' ? 'Nome' : 'Telefone com DDD'}
            </label>
            <Input
              id={'conta-' + campo}
              autoComplete={campo === 'nome' ? 'name' : 'tel'}
              inputMode={campo === 'telefone' ? 'tel' : 'text'}
              aria-invalid={!!conta.formState.errors[campo]}
              aria-describedby={
                conta.formState.errors[campo] ? 'conta-' + campo + '-erro' : undefined
              }
              {...conta.register(campo)}
            />
            {conta.formState.errors[campo] && (
              <p id={'conta-' + campo + '-erro'} className="text-sm text-destructive">
                {conta.formState.errors[campo]?.message}
              </p>
            )}
          </div>
        ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" {...conta.register('consentimentoMarketing')} /> Aceito receber
          comunicações de marketing
        </label>
        <Button disabled={pendente} type="submit">
          {pendente ? 'Salvando...' : 'Salvar dados'}
        </Button>
      </form>
      <form
        noValidate
        onSubmit={senha.handleSubmit((d) => {
          setMensagemSenha('');
          iniciarSenha(async () => {
            const r = await alterarSenha(d);
            if ('sucesso' in r && r.sucesso) {
              senha.reset();
              setMensagemSenha('Senha alterada. Sua sessão atual permanece ativa.');
            } else {
              if ('erro' in r && r.erro) setMensagemSenha(r.erro);
              let foco = true;
              for (const campo of ['senhaAtual', 'novaSenha', 'confirmacao'] as const) {
                const msg = r.errors?.[campo]?.[0];
                if (msg) {
                  senha.setError(campo, { message: msg }, { shouldFocus: foco });
                  foco = false;
                }
              }
            }
          });
        })}
        className="space-y-4"
      >
        <h2 className="text-xl font-semibold">Alterar senha</h2>
        {mensagemSenha && <p role="status">{mensagemSenha}</p>}
        {(['senhaAtual', 'novaSenha', 'confirmacao'] as const).map((campo) => (
          <div key={campo} className="space-y-1">
            <label htmlFor={'conta-' + campo}>
              {campo === 'senhaAtual'
                ? 'Senha atual'
                : campo === 'novaSenha'
                  ? 'Nova senha'
                  : 'Confirme a nova senha'}
            </label>
            <Input
              id={'conta-' + campo}
              type="password"
              autoComplete={campo === 'senhaAtual' ? 'current-password' : 'new-password'}
              aria-invalid={!!senha.formState.errors[campo]}
              aria-describedby={
                senha.formState.errors[campo] ? 'conta-' + campo + '-erro' : undefined
              }
              {...senha.register(campo)}
            />
            {senha.formState.errors[campo] && (
              <p id={'conta-' + campo + '-erro'} className="text-sm text-destructive">
                {senha.formState.errors[campo]?.message}
              </p>
            )}
          </div>
        ))}
        <Button disabled={senhaPendente} type="submit">
          {senhaPendente ? 'Alterando...' : 'Alterar senha'}
        </Button>
      </form>
    </div>
  );
}
