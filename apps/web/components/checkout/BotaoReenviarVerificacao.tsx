'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { reenviarVerificacao } from '@/app/(auth)/verificar-email/actions';
import { Button } from '@/components/ui/button';
import { MENSAGEM_ERRO_GERAL } from '@/lib/erros-api';

export function BotaoReenviarVerificacao() {
  const router = useRouter();
  const [reenviando, setReenviando] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [aviso, setAviso] = useState<string>();
  const [erro, setErro] = useState<string>();
  const trava = useRef(false);
  const emCooldown = cooldown > 0;
  useEffect(() => { if (!emCooldown) return; const id = window.setInterval(() => setCooldown((s) => (s <= 1 ? 0 : s - 1)), 1000); return () => window.clearInterval(id); }, [emCooldown]);
  async function acionarReenvio() {
    if (trava.current || cooldown > 0) return;
    trava.current = true; setReenviando(true); setAviso(undefined); setErro(undefined);
    try {
      const res = await reenviarVerificacao();
      if (res.jaVerificado) { setAviso(res.mensagem ?? 'Seu e-mail já está verificado.'); router.refresh(); return; }
      if (res.ok) { setAviso(res.mensagem ?? 'Enviamos um novo link de verificação para o seu e-mail.'); setCooldown(60); return; }
      if (res.aguardarSegundos && res.aguardarSegundos > 0) setCooldown(res.aguardarSegundos);
      setErro(res.erro ?? MENSAGEM_ERRO_GERAL);
    } catch { setErro(MENSAGEM_ERRO_GERAL); } finally { trava.current = false; setReenviando(false); }
  }
  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" disabled={reenviando || emCooldown} onClick={acionarReenvio} className="num border-warning-strong bg-card">{reenviando ? 'Reenviando...' : emCooldown ? `Reenviar e-mail em ${cooldown} s` : 'Reenviar e-mail de verificação'}</Button><Link href="/verificar-email?pendente=1" className="tap inline-flex items-center rounded-lg px-3 text-sm font-medium text-primary-text underline">Informar código de verificação</Link></div>
      {erro && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive">{erro}</p>}
      <div role="status" aria-live="polite" className="num space-y-1 text-sm text-muted-foreground">{aviso && <p className="rounded-lg bg-success-soft p-3 text-success">{aviso}</p>}{emCooldown && <p>Aguarde {cooldown} {cooldown === 1 ? 'segundo' : 'segundos'} para solicitar um novo envio.</p>}</div>
    </div>
  );
}
