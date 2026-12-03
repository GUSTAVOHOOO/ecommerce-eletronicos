'use client';
// [UC-ADM-10] [RN-AVA-04..05] Listagem e moderação de avaliações (ocultar com motivo e reexibir).
import { Dialog } from '@base-ui/react/dialog';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { exibirAvaliacaoAdmin, ocultarAvaliacaoAdmin, type ResultadoModeracaoAvaliacao } from '@/app/(admin)/admin/avaliacoes/actions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AvaliacaoAdminSaida } from '@/lib/admin-avaliacoes';
export interface ListaModeracaoAvaliacoesProps { avaliacoes: AvaliacaoAdminSaida[]; aoOcultar?: (id: string, entrada: { motivo: string }) => Promise<ResultadoModeracaoAvaliacao>; aoExibir?: (id: string) => Promise<ResultadoModeracaoAvaliacao>; }
const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const fmtData = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : DATA_BR.format(d); };
const ocultarFormSchema = z.object({ motivo: z.string({ error: 'Informe o motivo obrigatório para ocultar a avaliação (RN-AVA-04).' }).trim().min(5, 'Informe o motivo obrigatório com pelo menos 5 caracteres (RN-AVA-04).').max(500, 'O motivo deve ter no máximo 500 caracteres.') });
export function ListaModeracaoAvaliacoes({ avaliacoes, aoOcultar = ocultarAvaliacaoAdmin, aoExibir = exibirAvaliacaoAdmin }: ListaModeracaoAvaliacoesProps) {
  const router = useRouter();
  const [atualizacoes, setAtualizacoes] = useState<Record<string, AvaliacaoAdminSaida>>({});
  const [alvo, setAlvo] = useState<AvaliacaoAdminSaida | null>(null), [pendenteId, setPendenteId] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null), [erroGeral, setErroGeral] = useState<string | null>(null);
  const { register, handleSubmit, reset, setError, clearErrors, formState: { errors, isSubmitting } } = useForm<{ motivo: string }>({ resolver: zodResolver(ocultarFormSchema), defaultValues: { motivo: '' } });
  const itens = avaliacoes.map((a) => { const loc = atualizacoes[a.id]; return loc && Date.parse(loc.atualizadoEm) >= Date.parse(a.atualizadoEm) ? loc : a; });
  const abrirModal = (av: AvaliacaoAdminSaida) => { setAviso(null); setErroGeral(null); reset({ motivo: '' }); clearErrors(); setAlvo(av); };
  const confirmarOcultacao = async (dados: { motivo: string }) => {
    if (!alvo) return;
    setPendenteId(alvo.id); const res = await aoOcultar(alvo.id, { motivo: dados.motivo }); setPendenteId(null);
    if (!res.ok) return setError('motivo', { type: 'server', message: res.errors?.motivo?.[0] ?? res.erro ?? 'Não foi possível ocultar a avaliação.' });
    setAtualizacoes((ant) => ({ ...ant, [res.avaliacao.id]: res.avaliacao })); setAlvo(null);
    setAviso(`Avaliação de ${res.avaliacao.autorNome} ocultada com motivo registrado e nota média recalculada.`); router.refresh();
  };
  const reexibir = async (av: AvaliacaoAdminSaida) => {
    setAviso(null); setErroGeral(null); setPendenteId(av.id); const res = await aoExibir(av.id); setPendenteId(null);
    if (!res.ok) return setErroGeral(res.erro ?? 'Não foi possível reexibir a avaliação.');
    setAtualizacoes((ant) => ({ ...ant, [res.avaliacao.id]: res.avaliacao }));
    setAviso(`Avaliação de ${res.avaliacao.autorNome} publicada novamente e nota média recalculada.`); router.refresh();
  };
  return (
    <div className="space-y-4">
      {aviso && <p role="status" aria-live="polite" className="rounded-lg bg-success-soft p-3 text-sm text-success">{aviso}</p>}
      {erroGeral && <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm text-destructive">{erroGeral}</p>}
      {itens.length === 0 ? <p role="status" className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground shadow-hairline">Nenhuma avaliação encontrada para os filtros selecionados.</p> : (
        <div className="space-y-3">{itens.map((av) => (
          <article key={av.id} aria-label={`Avaliação de ${av.autorNome} sobre ${av.produtoNome}`} className="rounded-xl bg-card p-4 shadow-hairline">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold text-foreground">{av.produtoNome}</h2><span className="num rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">Nota {av.nota} de 5</span><Badge variant={av.oculta ? 'warning' : 'success'}>{av.oculta ? 'Oculta' : 'Publicada'}</Badge></div><p className="mt-1 text-xs text-muted-foreground">Por {av.autorNome} · <span className="code">{fmtData(av.criadoEm)}</span></p></div>
              {av.oculta ? <Button type="button" variant="outline" size="sm" disabled={pendenteId === av.id} onClick={() => { void reexibir(av); }}>{pendenteId === av.id ? 'Reexibindo...' : 'Reexibir'}</Button> : <Button type="button" variant="outline" size="sm" disabled={pendenteId === av.id} onClick={() => abrirModal(av)}>Ocultar</Button>}
            </div>
            <p className={`mt-2 text-sm ${av.oculta ? 'text-muted-foreground' : 'text-foreground'}`}>{av.comentario?.trim() || 'Sem comentário escrito.'}</p>
            {av.oculta && <p className="mt-2 rounded-lg bg-warning-soft p-2.5 text-xs text-warning"><strong>Motivo da ocultação:</strong> {av.motivoOcultacao ?? 'Ocultada pela moderação.'}{av.ocultadaPorNome ? ` · Por ${av.ocultadaPorNome}` : ''}</p>}
          </article>
        ))}</div>
      )}
      <Dialog.Root open={!!alvo} onOpenChange={(ab) => { if (!ab && !isSubmitting) setAlvo(null); }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50 transition-opacity duration-[200ms] ease-snappy data-[starting-style]:opacity-0 data-[ending-style]:opacity-0" />
          <Dialog.Popup data-motion="scale" className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover p-6 text-popover-foreground shadow-popover transition-[opacity,transform] duration-[200ms] ease-snappy data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0">
            <Dialog.Title className="text-lg font-semibold text-foreground">Ocultar Avaliação</Dialog.Title>
            <Dialog.Description className="mt-1 text-xs text-muted-foreground">A avaliação deixa de contar na nota média do produto, mas continua visível para o autor com o motivo informado (RN-AVA-05).</Dialog.Description>
            <form onSubmit={handleSubmit(confirmarOcultacao)} noValidate className="mt-4 space-y-4">
              <div><label htmlFor="ava-motivo-input" className="block text-sm font-medium text-foreground">Motivo obrigatório da ocultação</label><textarea id="ava-motivo-input" rows={3} aria-invalid={!!errors.motivo} aria-describedby={errors.motivo ? 'ava-motivo-erro' : undefined} placeholder="Ex.: Linguagem ofensiva ou spam sem relação com o produto." className="mt-1 min-h-24 w-full rounded-lg border border-input bg-card p-3 text-base text-foreground aria-invalid:border-destructive" {...register('motivo')} />{errors.motivo?.message && <p id="ava-motivo-erro" role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.motivo.message}</p>}</div>
              <div className="flex flex-wrap justify-end gap-2"><Dialog.Close render={<Button type="button" variant="outline" disabled={isSubmitting} />}>Cancelar</Dialog.Close><Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Ocultando...' : 'Confirmar ocultação'}</Button></div>
            </form>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
