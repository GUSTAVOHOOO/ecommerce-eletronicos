import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { Badge } from '@/components/ui/badge';
import { formatarDataOcorrencia, listarOcorrenciasAdmin, parsePaginaOcorrencias, statusOcorrenciaSchema, tipoOcorrenciaSchema } from '@/lib/admin-ocorrencias';
import { exigirPapel } from '@/lib/dal';
import { ROTULO_RESOLUCAO_OCORRENCIA, ROTULO_TIPO_OCORRENCIA } from '@/lib/schemas/operacao';

export const metadata: Metadata = { title: 'Ocorrências — Painel do Administrador', description: 'Fila e histórico de ocorrências registradas pela Operação Logística (UC-ADM-09).' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const FILTROS = [{ valor: undefined, rotulo: 'Todas', href: '/admin/ocorrencias' }, { valor: 'ABERTA' as const, rotulo: 'Abertas', href: '/admin/ocorrencias?status=ABERTA' }, { valor: 'RESOLVIDA' as const, rotulo: 'Resolvidas', href: '/admin/ocorrencias?status=RESOLVIDA' }] as const;
const BTN_ATIVO = 'tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover', BTN_SEC = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-4 text-sm font-medium text-foreground hover:bg-muted';

export default async function AdminOcorrenciasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/ocorrencias' });
  const bruto = await searchParams, status = statusOcorrenciaSchema.safeParse(primeiro(bruto.status)).data, tipo = tipoOcorrenciaSchema.safeParse(primeiro(bruto.tipo)).data;
  const lista = await listarOcorrenciasAdmin({ status, tipo, page: parsePaginaOcorrencias(bruto.page), retorno: '/admin/ocorrencias' });
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Ocorrências</h1><p className="mt-1 text-sm text-muted-foreground">Ocorrências abertas travam o Pedido sem alterar o Status (RN-LOG-03). Resolva liberando a separação ou cancelando o Pedido.</p></div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card p-4 shadow-hairline"><nav aria-label="Filtrar ocorrências por status" className="flex flex-wrap items-center gap-2">{FILTROS.map((f) => { const ativo = status === f.valor; return <Link key={f.rotulo} href={f.href} prefetch={false} aria-current={ativo ? 'page' : undefined} className={ativo ? BTN_ATIVO : BTN_SEC}>{f.rotulo}</Link>; })}</nav><p aria-live="polite" className="num text-sm text-muted-foreground">Mostrando {lista.itens.length} de {lista.total} {lista.total === 1 ? 'ocorrência' : 'ocorrências'}</p></div>
      {lista.itens.length === 0 ? <p role="status" className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground shadow-hairline">Nenhuma ocorrência encontrada para o filtro selecionado.</p> : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {lista.itens.map((o) => (<article key={o.id} className={`rounded-xl bg-card p-5 shadow-hairline ${o.status === 'ABERTA' ? 'border-l-4 border-l-warning-strong' : 'border-l-4 border-l-success'}`}><div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2"><span className="code text-sm font-bold text-foreground">Pedido #{o.numeroPedido}</span><Badge variant={o.status === 'ABERTA' ? 'warning' : 'success'}>{o.status === 'ABERTA' ? 'Aberta' : 'Resolvida'}</Badge><Badge variant="secondary">{ROTULO_TIPO_OCORRENCIA[o.tipo]}</Badge></div><time dateTime={o.criadoEm} className="code text-xs text-muted-foreground">{formatarDataOcorrencia(o.criadoEm)}</time></div><p className="mt-2 text-sm text-foreground">{o.descricao}</p><p className="mt-1 text-xs text-muted-foreground">Aberta por <strong>{o.abertaPorNome}</strong>{o.resolucao ? <> · Decisão: <strong>{ROTULO_RESOLUCAO_OCORRENCIA[o.resolucao]}</strong></> : null}</p><div className="mt-4 flex flex-wrap gap-2"><Link href={`/admin/ocorrencias/${o.id}`} prefetch={false} className={o.status === 'ABERTA' ? BTN_ATIVO : BTN_SEC}>{o.status === 'ABERTA' ? 'Resolver ocorrência' : 'Ver detalhes'}</Link><Link href={`/admin/pedidos/${o.pedidoId}`} prefetch={false} className={BTN_SEC}>Ver pedido</Link></div></article>))}
        </div>
      )}
      <PaginacaoExplicita paginaAtual={lista.page} totalItens={lista.total} itensPorPagina={lista.size} caminhoBase="/admin/ocorrencias" parametros={{ status, tipo }} rotulo={{ singular: 'ocorrência', plural: 'ocorrências' }} />
    </div>
  );
}
