'use client';
// [UC-ADM-07] [RN-CON-05..07] [D-50] [RNF-SEG-01] [RNF-INT-01] Gestão de contas internas com senhaTemporaria única.
import { zodResolver } from '@hookform/resolvers/zod';
import { Copy, KeyRound, ShieldAlert, UserPlus, X } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { atualizarContaInternaAdmin, criarContaInternaAdmin, redefinirSenhaContaInternaAdmin } from '@/app/(admin)/admin/contas-internas/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { ContaInternaSaida, PapelInterno } from '@/lib/admin-contas';

export interface GestorContasInternasProps { contasIniciais: ContaInternaSaida[]; usuarioAtualId?: string; }
type CredencialUnica = { nome: string; email: string; senhaTemporaria: string; motivo: string };
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const formatarAcesso = (iso: string | null) => (!iso ? 'Nunca acessou' : Number.isNaN(Date.parse(iso)) ? iso : DATA_BR.format(new Date(iso)));
const situacao = (c: ContaInternaSaida) => !c.ativo ? { rotulo: 'Desativada', variant: 'destructive' as const } : c.trocaSenhaObrigatoria ? { rotulo: 'Senha temporária', variant: 'warning' as const } : { rotulo: 'Ativa', variant: 'success' as const };
const formSchema = z.object({ nome: z.string({ error: 'Informe o nome completo.' }).trim().min(2, 'O nome deve ter entre 2 e 120 caracteres.').max(120, 'O nome deve ter entre 2 e 120 caracteres.'), email: z.string({ error: 'Informe um e-mail válido.' }).trim().max(254, 'Informe um e-mail válido.').pipe(z.email('Informe um e-mail válido.')), papel: z.enum(['OPERADOR_LOGISTICO', 'ADMINISTRADOR']) });
type FormConta = z.infer<typeof formSchema>;

export function GestorContasInternas({ contasIniciais, usuarioAtualId }: GestorContasInternasProps) {
  const [contas, setContas] = useState(contasIniciais), [credencial, setCredencial] = useState<CredencialUnica | null>(null);
  const [aviso, setAviso] = useState<string | null>(null), [erroAcao, setErroAcao] = useState<string | null>(null), [avisoCopia, setAvisoCopia] = useState('');
  const [pendenteId, setPendenteId] = useState<string | null>(null), [, iniciar] = useTransition(), dialogRef = useRef<HTMLDivElement>(null);
  const { register, handleSubmit, reset, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<FormConta>({ resolver: zodResolver(formSchema), defaultValues: { nome: '', email: '', papel: 'OPERADOR_LOGISTICO' } });

  useEffect(() => {
    if (!credencial) return;
    dialogRef.current?.focus();
    const aoTeclar = (e: KeyboardEvent) => { if (e.key === 'Escape') { setCredencial(null); setAvisoCopia(''); } };
    window.addEventListener('keydown', aoTeclar); return () => window.removeEventListener('keydown', aoTeclar);
  }, [credencial]);
  const abrirCredencial = (c: { nome: string; email: string }, senhaTemporaria: string, motivo: string) => { setAvisoCopia(''); setCredencial({ nome: c.nome, email: c.email, senhaTemporaria, motivo }); };
  const fecharCredencial = () => { setCredencial(null); setAvisoCopia(''); };
  const copiarSenha = async () => { if (!credencial) return; try { await navigator.clipboard.writeText(credencial.senhaTemporaria); setAvisoCopia('Senha temporária copiada para a área de transferência.'); } catch { setAvisoCopia('Não foi possível copiar automaticamente. Selecione e copie a senha manualmente.'); } };
  const executarLinha = (conta: ContaInternaSaida, fn: () => Promise<Awaited<ReturnType<typeof atualizarContaInternaAdmin>>>, aoOk: (res: Extract<Awaited<ReturnType<typeof atualizarContaInternaAdmin>>, { ok: true }>) => void, msgErro: string) => {
    setAviso(null); setErroAcao(null); setPendenteId(conta.id);
    iniciar(async () => { const res = await fn(); setPendenteId(null); if (!res.ok) return setErroAcao(res.erro ?? msgErro); aoOk(res); });
  };
  async function criar(d: FormConta) {
    clearErrors(); setAviso(null); setErroAcao(null);
    const res = await criarContaInternaAdmin(d);
    if (res.ok && res.conta) { setContas((a) => [res.conta!, ...a]); reset({ nome: '', email: '', papel: 'OPERADOR_LOGISTICO' }); setAviso(`Conta interna criada para ${res.conta.nome}.`); if (res.senhaTemporaria) abrirCredencial(res.conta, res.senhaTemporaria, 'Conta criada com troca de senha obrigatória no primeiro acesso.'); return; }
    if (!res.ok) { for (const c of ['nome', 'email', 'papel'] as const) { const m = res.errors?.[c]?.[0]; if (m) setError(c, { type: 'server', message: m }); } if (res.erro && !['nome', 'email', 'papel'].some((c) => res.errors?.[c]?.[0])) setError('root', { type: 'server', message: res.erro }); }
  }
  const atualizarConta = (c: ContaInternaSaida, entrada: { papel?: PapelInterno; ativo?: boolean }, msgOk: string) => executarLinha(c, () => atualizarContaInternaAdmin(c.id, entrada), (r) => { if (r.conta) setContas((a) => a.map((i) => (i.id === c.id ? r.conta! : i))); setAviso(msgOk); if (r.senhaTemporaria) abrirCredencial(r.conta ?? c, r.senhaTemporaria, 'Conta reativada com nova senha temporária obrigatória no próximo acesso.'); }, 'Não foi possível atualizar a conta interna.');
  const redefinirSenha = (c: ContaInternaSaida) => executarLinha(c, () => redefinirSenhaContaInternaAdmin(c.id), (r) => { setContas((a) => a.map((i) => (i.id === c.id ? { ...i, trocaSenhaObrigatoria: true } : i))); setAviso(`Senha redefinida para ${c.nome} e sessões anteriores encerradas.`); if (r.senhaTemporaria) abrirCredencial(c, r.senhaTemporaria, 'Nova senha temporária gerada. Todas as sessões anteriores foram encerradas.'); }, 'Não foi possível redefinir a senha.');

  return (
    <div className="space-y-6">
      {aviso && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm text-success">{aviso}</p>}
      {erroAcao && <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive"><ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span>{erroAcao}</span></div>}
      {credencial && <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"><div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="titulo-senha-temporaria" tabIndex={-1} className="w-full max-w-lg rounded-xl border border-border-strong bg-popover p-6 text-popover-foreground shadow-popover"><div className="flex items-start justify-between gap-3"><h2 id="titulo-senha-temporaria" className="text-lg font-semibold">Senha temporária (exibição única)</h2><Button type="button" variant="outline" size="sm" className="tap" aria-label="Fechar aviso de senha temporária" onClick={fecharCredencial}><X aria-hidden="true" />Fechar</Button></div><p className="mt-2 text-sm text-muted-foreground">{credencial.motivo} Entregue para <strong className="text-foreground">{credencial.nome}</strong> ({credencial.email}). Após fechar este aviso, a senha não poderá ser exibida novamente.</p><div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-strong bg-muted p-3"><code data-testid="senha-temporaria-valor" className="code break-all text-base font-semibold text-foreground">{credencial.senhaTemporaria}</code><Button type="button" variant="default" size="sm" className="tap" onClick={copiarSenha}><Copy aria-hidden="true" />Copiar senha</Button></div><p role="status" aria-live="polite" className="mt-2 min-h-5 text-sm text-success">{avisoCopia}</p><div className="mt-4 flex justify-end"><Button type="button" variant="outline" onClick={fecharCredencial}>Fechar e ocultar senha</Button></div></div></div>}
      <Card><CardHeader><h2 className="text-base font-semibold">Nova conta interna</h2></CardHeader><CardContent><form onSubmit={handleSubmit(criar)} noValidate className="grid gap-3 md:grid-cols-12">
        {errors.root?.message && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive md:col-span-12">{errors.root.message}</p>}
        <div className="space-y-1 md:col-span-4"><label htmlFor="conta-nome" className="text-sm font-medium">Nome completo</label><Input id="conta-nome" aria-invalid={!!errors.nome} aria-describedby={errors.nome ? 'conta-nome-erro' : undefined} {...register('nome')} />{errors.nome && <p id="conta-nome-erro" role="alert" className="text-xs font-medium text-destructive">{errors.nome.message}</p>}</div>
        <div className="space-y-1 md:col-span-4"><label htmlFor="conta-email" className="text-sm font-medium">E-mail corporativo</label><Input id="conta-email" type="email" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'conta-email-erro' : undefined} {...register('email')} />{errors.email && <p id="conta-email-erro" role="alert" className="text-xs font-medium text-destructive">{errors.email.message}</p>}</div>
        <div className="space-y-1 md:col-span-2"><label htmlFor="conta-papel" className="text-sm font-medium">Papel</label><select id="conta-papel" className="min-h-12 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground" {...register('papel')}><option value="OPERADOR_LOGISTICO">Operador Logístico</option><option value="ADMINISTRADOR">Administrador</option></select></div>
        <div className="flex items-end md:col-span-2"><Button type="submit" className="w-full" disabled={isSubmitting}><UserPlus aria-hidden="true" />{isSubmitting ? 'Criando...' : 'Criar conta'}</Button></div>
      </form></CardContent></Card>
      {contas.length === 0 ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Nenhuma conta interna encontrada.</CardContent></Card> : (
        <div role="region" aria-label="Tabela de contas internas" tabIndex={0} className="overflow-x-auto rounded-xl bg-card shadow-hairline"><table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-3 font-semibold">Nome</th><th className="px-3 py-3 font-semibold">E-mail</th><th className="px-3 py-3 font-semibold">Papel</th><th className="px-3 py-3 font-semibold">Situação</th><th className="px-3 py-3 font-semibold">Último acesso</th><th className="px-3 py-3 font-semibold">Ações</th></tr></thead>
          <tbody className="divide-y divide-border">{contas.map((c) => { const st = situacao(c), ocup = pendenteId === c.id; return <tr key={c.id}><td className="px-3 py-3 font-medium text-foreground"><span>{c.nome}</span>{c.id === usuarioAtualId && <Badge variant="secondary" className="ml-2">Sua conta</Badge>}</td><td className="code px-3 py-3 text-xs text-muted-foreground">{c.email}</td><td className="px-3 py-3"><select aria-label={`Papel de ${c.nome}`} value={c.papel} disabled={ocup} onChange={(e) => { const p = e.target.value as PapelInterno; if (p !== c.papel) atualizarConta(c, { papel: p }, `Papel de ${c.nome} atualizado e sessões encerradas.`); }} className="min-h-12 rounded-lg border border-input bg-card px-2.5 text-sm text-foreground"><option value="ADMINISTRADOR">Administrador</option><option value="OPERADOR_LOGISTICO">Operador Logístico</option></select></td><td className="px-3 py-3"><Badge variant={st.variant}>{st.rotulo}</Badge></td><td className="num px-3 py-3 text-xs text-muted-foreground whitespace-nowrap">{formatarAcesso(c.ultimoAcessoEm)}</td><td className="px-3 py-3"><div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" className="tap" disabled={ocup || !c.ativo} aria-label={`Redefinir senha de ${c.nome}`} onClick={() => redefinirSenha(c)}><KeyRound aria-hidden="true" />Redefinir senha</Button>{c.ativo ? <Button type="button" variant="outline" size="sm" className="tap text-destructive hover:bg-destructive-soft" disabled={ocup} aria-label={`Desativar ${c.nome}`} onClick={() => atualizarConta(c, { ativo: false }, `Conta de ${c.nome} desativada e sessões encerradas.`)}>Desativar</Button> : <Button type="button" variant="outline" size="sm" className="tap" disabled={ocup} aria-label={`Reativar ${c.nome}`} onClick={() => atualizarConta(c, { ativo: true }, `Conta de ${c.nome} reativada com nova senha temporária.`)}>Reativar</Button>}</div></td></tr>; })}</tbody>
        </table></div>
      )}
    </div>
  );
}
