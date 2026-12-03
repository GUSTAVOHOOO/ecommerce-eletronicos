'use client';
// [UC-ADM-04] [RN-PRC-01..03] [RN-PED-02] Gestor de Promoções por Produto.
import { zodResolver } from '@hookform/resolvers/zod';
import { type ComponentProps, useMemo, useState, useTransition } from 'react';
import { type RegisterOptions, useForm } from 'react-hook-form';
import { z } from 'zod';
import { criarPromocaoAdmin, encerrarPromocaoAdmin, excluirPromocaoFuturaAdmin } from '@/app/(admin)/admin/produtos/[id]/promocoes/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { PromocaoConflitanteSaida, PromocaoSaida } from '@/lib/admin-promocoes';
import { formatarCentavosBrl } from '@/lib/dinheiro';

export interface GestorPromocoesProps { produtoId: string; precoNormalCentavos: number; promocoesIniciais: PromocaoSaida[]; agoraMs?: number; }
type FormPromo = { precoPromocionalCentavos: number; inicioEm: string; fimEm: string };
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const paraIsoSp = (v: string) => { const s = v.trim(); if (!s) return ''; return /(?:Z|[+-]\d{2}:\d{2})$/.test(s) ? new Date(s).toISOString() : new Date(`${/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s) ? `${s}:00` : s}-03:00`).toISOString(); };
const ordenar = (l: PromocaoSaida[]) => [...l].sort((a, b) => Date.parse(b.inicioEm) - Date.parse(a.inicioEm) || b.id.localeCompare(a.id));
const statusDe = (p: PromocaoSaida, agora: number) => p.vigente ? { tipo: 'vigente' as const, rotulo: 'Vigente', variant: 'success' as const } : Date.parse(p.inicioEm) > agora ? { tipo: 'futura' as const, rotulo: 'Futura', variant: 'default' as const } : { tipo: 'encerrada' as const, rotulo: 'Encerrada', variant: 'secondary' as const };

export function GestorPromocoes({ produtoId, precoNormalCentavos, promocoesIniciais, agoraMs }: GestorPromocoesProps) {
  const [promocoes, setPromocoes] = useState(() => ordenar(promocoesIniciais)), [agora, setAgora] = useState(() => agoraMs ?? Date.now());
  const [aviso, setAviso] = useState<string | null>(null), [erroLista, setErroLista] = useState<string | null>(null), [conflito, setConflito] = useState<PromocaoConflitanteSaida | null>(null), [pendenteId, setPendenteId] = useState<string | null>(null), [, iniciar] = useTransition();
  const schema = useMemo(() => z.object({
    precoPromocionalCentavos: z.number({ error: 'Informe o preço promocional em centavos.' }).int('Informe o preço em centavos inteiros.').min(1, 'O preço promocional deve ser maior que zero.').refine((v) => v < precoNormalCentavos, `O preço promocional deve ser menor que o preço normal (${formatarCentavosBrl(precoNormalCentavos)}).`),
    inicioEm: z.string().trim().min(1, 'Informe a data e hora de início.').refine((v) => Number.isFinite(Date.parse(paraIsoSp(v))), 'Data de início inválida.'),
    fimEm: z.string().trim().min(1, 'Informe a data e hora de fim.').refine((v) => Number.isFinite(Date.parse(paraIsoSp(v))), 'Data de fim inválida.'),
  }).refine((d) => Date.parse(paraIsoSp(d.fimEm)) > Date.parse(paraIsoSp(d.inicioEm)), { path: ['fimEm'], error: 'A data de fim deve ser posterior à data de início.' }), [precoNormalCentavos]);
  const { register, handleSubmit, reset, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<FormPromo>({ resolver: zodResolver(schema), defaultValues: { precoPromocionalCentavos: undefined, inicioEm: '', fimEm: '' } });

  async function criar(d: FormPromo) {
    clearErrors(); setAviso(null); setErroLista(null); setConflito(null);
    const res = await criarPromocaoAdmin(produtoId, { precoPromocionalCentavos: d.precoPromocionalCentavos, inicioEm: paraIsoSp(d.inicioEm), fimEm: paraIsoSp(d.fimEm) });
    if (res.ok && res.promocao) { const ts = Date.parse(res.promocao.criadaEm); if (Number.isFinite(ts)) setAgora(ts); setPromocoes((a) => ordenar([res.promocao!, ...a])); reset({ precoPromocionalCentavos: undefined, inicioEm: '', fimEm: '' }); return setAviso('Promoção criada com sucesso.'); }
    if (!res.ok) {
      if (res.codigo === 'PROMOCAO_SOBREPOSTA' && res.promocaoConflitante) setConflito(res.promocaoConflitante);
      for (const c of ['precoPromocionalCentavos', 'inicioEm', 'fimEm'] as const) { const m = res.errors?.[c]?.[0]; if (m) setError(c, { type: 'server', message: m }); }
      if (res.erro && !res.promocaoConflitante && !['precoPromocionalCentavos', 'inicioEm', 'fimEm'].some((c) => res.errors?.[c]?.[0])) setError('root', { type: 'server', message: res.erro });
    }
  }
  const acaoLinha = (id: string, tipo: 'encerrar' | 'excluir') => {
    setAviso(null); setErroLista(null); setPendenteId(id);
    iniciar(async () => {
      const res = tipo === 'encerrar' ? await encerrarPromocaoAdmin(produtoId, id) : await excluirPromocaoFuturaAdmin(produtoId, id);
      setPendenteId(null);
      if (!res.ok) return setErroLista(res.erro ?? 'Não foi possível atualizar a promoção.');
      setAgora(Date.now());
      if (tipo === 'encerrar' && res.promocao) { setPromocoes((a) => a.map((p) => (p.id === id ? res.promocao! : p))); setAviso('Promoção vigente encerrada. Pedidos já criados mantêm o preço registrado.'); }
      else { setPromocoes((a) => a.filter((p) => p.id !== id)); setAviso('Promoção futura excluída antes do início da vigência.'); }
    });
  };
  const campo = (nome: keyof FormPromo, rotulo: string, id: string, reg?: RegisterOptions<FormPromo, keyof FormPromo>, extra: ComponentProps<'input'> = {}) => {
    const err = errors[nome]?.message;
    return <div className="space-y-1 md:col-span-3"><label htmlFor={id} className="text-sm font-medium">{rotulo}</label><Input id={id} aria-invalid={!!err} aria-describedby={err ? `${id}-erro` : undefined} {...extra} {...register(nome, reg)} />{err && <p id={`${id}-erro`} role="alert" className="text-xs font-medium text-destructive">{err}</p>}</div>;
  };
  return (
    <div className="space-y-6">
      {aviso && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm text-success">{aviso}</p>}
      {erroLista && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">{erroLista}</p>}
      {conflito && <div role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive"><p className="font-semibold">Conflito de vigência (409): o período se sobrepõe a outra promoção deste produto.</p><p className="num mt-1">Promoção conflitante: {formatarCentavosBrl(conflito.precoPromocionalCentavos)} · {DATA_BR.format(new Date(conflito.inicioEm))} — {DATA_BR.format(new Date(conflito.fimEm))}.</p></div>}
      <Card><CardHeader><h2 className="text-base font-semibold">Nova Promoção</h2></CardHeader><CardContent><form onSubmit={handleSubmit(criar)} noValidate className="grid gap-3 md:grid-cols-12">
        {errors.root?.message && <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive md:col-span-12">{errors.root.message}</p>}
        {campo('precoPromocionalCentavos', 'Preço promocional (centavos)', 'promo-preco', { valueAsNumber: true }, { type: 'number', min: 1, step: 1, inputMode: 'numeric', className: 'num' })}
        {campo('inicioEm', 'Início (America/Sao_Paulo)', 'promo-inicio', undefined, { type: 'datetime-local' })}
        {campo('fimEm', 'Fim (America/Sao_Paulo)', 'promo-fim', undefined, { type: 'datetime-local' })}
        <div className="flex items-end md:col-span-3"><Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Salvando...' : 'Criar promoção'}</Button></div>
      </form></CardContent></Card>
      {promocoes.length === 0 ? <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Nenhuma promoção cadastrada para este produto.</CardContent></Card> : (
        <div role="region" aria-label="Tabela de Promoções" tabIndex={0} className="overflow-x-auto rounded-xl bg-card shadow-hairline"><table className="w-full min-w-[700px] text-left text-sm">
          <thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-2.5 font-semibold">Preço original</th><th className="px-3 py-2.5 font-semibold">Preço promocional</th><th className="px-3 py-2.5 font-semibold">Período (America/Sao_Paulo)</th><th className="px-3 py-2.5 font-semibold">Situação</th><th className="px-3 py-2.5 font-semibold">Ação</th></tr></thead>
          <tbody className="divide-y divide-border">{promocoes.map((p) => { const st = statusDe(p, agora); return <tr key={p.id}><td className={`num px-3 py-3 text-muted-foreground ${st.tipo !== 'encerrada' ? 'line-through' : ''}`}>{formatarCentavosBrl(precoNormalCentavos)}</td><td className={`num px-3 py-3 font-semibold ${st.tipo !== 'encerrada' ? 'text-primary-text' : 'text-muted-foreground'}`}>{formatarCentavosBrl(p.precoPromocionalCentavos)}</td><td className="code px-3 py-3 text-xs">{DATA_BR.format(new Date(p.inicioEm))} — {DATA_BR.format(new Date(p.fimEm))}</td><td className="px-3 py-3"><Badge variant={st.variant}>{st.rotulo}</Badge></td><td className="px-3 py-3">{st.tipo === 'vigente' ? <Button type="button" variant="outline" size="sm" className="tap" disabled={pendenteId === p.id} onClick={() => acaoLinha(p.id, 'encerrar')}>Encerrar agora</Button> : st.tipo === 'futura' ? <Button type="button" variant="outline" size="sm" className="tap text-destructive hover:bg-destructive-soft" disabled={pendenteId === p.id} onClick={() => acaoLinha(p.id, 'excluir')}>Excluir futura</Button> : <span className="text-xs text-muted-foreground">Histórico preservado</span>}</td></tr>; })}</tbody>
        </table></div>
      )}
    </div>
  );
}
