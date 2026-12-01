import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { FormResolverOcorrencia } from '@/components/admin/FormResolverOcorrencia';
import { Badge } from '@/components/ui/badge';
import { detalharOcorrenciaAdmin, formatarDataOcorrencia } from '@/lib/admin-ocorrencias';
import { exigirPapel } from '@/lib/dal';
import { ROTULO_RESOLUCAO_OCORRENCIA, ROTULO_TIPO_OCORRENCIA } from '@/lib/schemas/operacao';

export const metadata: Metadata = { title: 'Detalhe da ocorrência — Painel do Administrador', description: 'Análise e resolução de ocorrência operacional (UC-ADM-09).' };
const LINK_SEC = 'tap inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground hover:bg-muted';
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();

export default async function AdminOcorrenciaDetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params, retorno = `/admin/ocorrencias/${id}`;
  await exigirPapel('ADMINISTRADOR', { retorno });
  const [o, busca] = await Promise.all([detalharOcorrenciaAdmin(id, retorno), searchParams ?? Promise.resolve<Record<string, string | string[] | undefined>>({})]);
  const conflitoJaResolvida = primeiro(busca.conflito) === 'ja-resolvida' && o.status !== 'ABERTA';
  return (
    <div className="space-y-5">
      <div><Link href="/admin/ocorrencias" prefetch={false} className={LINK_SEC}><ArrowLeft aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} /><span>Voltar para ocorrências</span></Link></div>
      {conflitoJaResolvida && (
        <p role="alert" className="rounded-lg border border-destructive bg-destructive-soft p-3 text-sm font-medium text-destructive">
          Esta ocorrência já foi resolvida por outro administrador.{o.resolucao ? ` Decisão registrada: ${ROTULO_RESOLUCAO_OCORRENCIA[o.resolucao]}.` : ''}{o.resolvidaEm ? ` Resolvida em ${formatarDataOcorrencia(o.resolvidaEm)}.` : ''}
        </p>
      )}
      <section aria-labelledby="h-ocorrencia" className={`rounded-xl bg-card p-5 shadow-hairline ${o.status === 'ABERTA' ? 'border-l-4 border-l-warning-strong' : 'border-l-4 border-l-success'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1"><div className="flex flex-wrap items-center gap-2"><h1 id="h-ocorrencia" className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Ocorrência · Pedido <span className="code">#{o.numeroPedido}</span></h1><Badge variant={o.status === 'ABERTA' ? 'warning' : 'success'}>{o.status === 'ABERTA' ? 'Aberta' : 'Resolvida'}</Badge><Badge variant="secondary">{ROTULO_TIPO_OCORRENCIA[o.tipo]}</Badge></div><p className="text-sm text-muted-foreground">Aberta por <strong>{o.abertaPorNome}</strong> em <time dateTime={o.criadoEm} className="num">{formatarDataOcorrencia(o.criadoEm)}</time></p></div>
          <div className="flex flex-wrap gap-2"><Link href={`/admin/pedidos/${o.pedidoId}`} prefetch={false} className={LINK_SEC}>Ver Pedido #{o.numeroPedido}</Link><Link href="/admin/produtos" prefetch={false} className={LINK_SEC}>Ajustar estoque (Produtos)</Link></div>
        </div>
        <div className="mt-4 rounded-lg border border-border bg-background p-4"><h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Relato da Operação Logística</h2><p className="mt-1 text-sm text-foreground">{o.descricao}</p></div>
        {o.status === 'ABERTA' && o.tipo === 'ESTOQUE_DIVERGENTE' && <p className="mt-3 text-xs text-muted-foreground">Estoque divergente (UC-ADM-09 3b): se precisar corrigir o saldo físico antes de decidir, acesse <Link href="/admin/produtos" prefetch={false} className="font-semibold text-primary-text underline">Produtos / Estoque</Link> e registre o ajuste (UC-ADM-03).</p>}
      </section>
      {o.status === 'ABERTA' ? <FormResolverOcorrencia ocorrenciaId={o.id} numeroPedido={o.numeroPedido} /> : (
        <section aria-labelledby="h-resolucao-gravada" className="rounded-xl border border-success bg-success-soft p-5"><h2 id="h-resolucao-gravada" className="inline-flex items-center gap-2 text-base font-semibold text-success"><CheckCircle2 aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} /><span>Ocorrência resolvida: {o.resolucao ? ROTULO_RESOLUCAO_OCORRENCIA[o.resolucao] : 'Resolvida'}</span></h2><p className="mt-2 text-sm text-foreground">{o.observacaoResolucao ?? 'Sem observação registrada.'}</p><p className="mt-2 text-xs text-muted-foreground">Resolvida por <strong>{o.resolvidaPorNome ?? 'Administrador'}</strong>{o.resolvidaEm ? <> em <time dateTime={o.resolvidaEm} className="num">{formatarDataOcorrencia(o.resolvidaEm)}</time></> : null} · Uma ocorrência só pode ser resolvida uma única vez (RN-LOG-04).</p></section>
      )}
    </div>
  );
}
