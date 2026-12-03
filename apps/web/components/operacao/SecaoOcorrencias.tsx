import { ShieldAlert } from 'lucide-react';
import type { OcorrenciaSaida } from '@/lib/operacao';
import { ROTULO_RESOLUCAO_OCORRENCIA, ROTULO_TIPO_OCORRENCIA } from '@/lib/schemas/operacao';

const DATA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

export function SecaoOcorrencias({ ocorrencias }: { readonly ocorrencias: readonly OcorrenciaSaida[] }) {
  const aberta = ocorrencias.find((o) => o.status === 'ABERTA'), anteriores = ocorrencias.filter((o) => o.status !== 'ABERTA');
  if (!aberta && anteriores.length === 0) return null;
  return (
    <div className="space-y-4">
      {aberta && (<section aria-labelledby="titulo-ocorrencia-aberta" className="rounded-xl border border-destructive border-l-4 border-l-destructive bg-destructive-soft p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="titulo-ocorrencia-aberta" className="inline-flex items-center gap-2 text-base font-semibold text-destructive"><ShieldAlert aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Ocorrência aberta: {ROTULO_TIPO_OCORRENCIA[aberta.tipo]}</span></h2><p className="text-xs font-medium text-destructive"><time dateTime={aberta.criadoEm} className="num">{DATA_BR.format(new Date(aberta.criadoEm))}</time> · {aberta.abertaPorNome}</p></div>
        <p className="mt-2 text-sm text-foreground">{aberta.descricao}</p>
        <p className="mt-2 text-xs font-semibold text-destructive">A separação e a expedição ficam bloqueadas até que o Administrador resolva esta ocorrência.</p>
      </section>)}
      {anteriores.length > 0 && (<section aria-labelledby="titulo-ocorrencias-anteriores" className="rounded-xl bg-card p-5 shadow-hairline">
        <h2 id="titulo-ocorrencias-anteriores" className="text-base font-semibold text-foreground">Ocorrências anteriores</h2>
        <ul className="mt-3 space-y-3">{anteriores.map((o) => (<li key={o.id} className="rounded-lg border border-border bg-muted/40 p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-foreground">{ROTULO_TIPO_OCORRENCIA[o.tipo]}</span><span className="rounded-full bg-card px-2.5 py-0.5 text-xs font-medium text-muted-foreground shadow-hairline">{o.resolucao ? ROTULO_RESOLUCAO_OCORRENCIA[o.resolucao] : 'Resolvida'}</span></div><p className="mt-1 text-foreground">{o.descricao}</p><p className="mt-1 text-xs text-muted-foreground">Aberta em <time dateTime={o.criadoEm} className="num">{DATA_BR.format(new Date(o.criadoEm))}</time> por {o.abertaPorNome}{o.resolvidaEm ? <> · Resolvida em <time dateTime={o.resolvidaEm} className="num">{DATA_BR.format(new Date(o.resolvidaEm))}</time>{o.resolvidaPorNome ? ` por ${o.resolvidaPorNome}` : ''}</> : null}</p>{o.observacaoResolucao && <p className="mt-1 text-xs text-muted-foreground">Resolução: {o.observacaoResolucao}</p>}</li>))}</ul>
      </section>)}
    </div>
  );
}
