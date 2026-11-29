'use client';
import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { confirmarEmail, reenviarEmail } from './actions';
export function Verificacao({ token }: { token?: string }) {
  const [status, setStatus] = useState<string>();
  const [erro, setErro] = useState<string>();
  const [segundos, setSegundos] = useState(0);
  const [pendente, iniciar] = useTransition();
  useEffect(() => {
    if (segundos <= 0) return;
    const timer = setTimeout(() => setSegundos((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [segundos]);
  function confirmar() {
    if (!token) return;
    setErro(undefined);
    iniciar(async () => {
      const r = await confirmarEmail(token);
      if (r.ok) setStatus('E-mail confirmado com sucesso.');
      else setErro(r.erro);
    });
  }
  function reenviar() {
    setErro(undefined);
    iniciar(async () => {
      const r = await reenviarEmail();
      if (r.ok) setStatus('Enviamos um novo link de verificação.');
      if (r.verificado) setStatus('Seu e-mail já está verificado.');
      if (r.erro) setErro(r.erro);
      if (r.segundos !== undefined) setSegundos(r.segundos);
    });
  }
  return (
    <div className="space-y-4">
      <p>Confirme seu e-mail pelo link enviado para você.</p>
      {status && (
        <p role="status" className="rounded-lg bg-success-soft p-3 text-sm text-success">
          {status}
        </p>
      )}
      {erro && (
        <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">
          {erro}
        </p>
      )}
      {token && (
        <Button type="button" onClick={confirmar} disabled={pendente}>
          {pendente ? 'Confirmando...' : 'Confirmar e-mail'}
        </Button>
      )}
      <div>
        <Button type="button" onClick={reenviar} disabled={pendente || segundos > 0}>
          {segundos > 0 ? `Reenviar em ${segundos} s` : pendente ? 'Enviando...' : 'Reenviar link'}
        </Button>
      </div>
      <p className="text-sm">
        <Link className="text-primary-text underline" href="/login">
          Entrar na conta
        </Link>{' '}
        ·{' '}
        <Link className="text-primary-text underline" href="/conta">
          Minha conta
        </Link>
      </p>
    </div>
  );
}
