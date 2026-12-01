import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { FilaOperacao } from '@/components/operacao/FilaOperacao';
import { exigirPapel } from '@/lib/dal';
import { listarFilaOperacao, statusOperacaoSchema } from '@/lib/operacao';

export const metadata: Metadata = { title: 'Fila de Pedidos — Operação Logística', description: 'Fila FIFO de pedidos pagos e em separação da Volt Eletrônicos.' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const parsePagina = (v: string | undefined) => { const n = v && /^\d+$/.test(v) ? Number(v) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : 1; };

export default async function FilaOperacaoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('OPERADOR_LOGISTICO', { retorno: '/operacao/pedidos' });
  const bruto = await searchParams;
  const statusAtivo = statusOperacaoSchema.safeParse(primeiro(bruto.status)).data;
  const atrasado = primeiro(bruto.atrasado) === 'true' ? true : undefined;
  const ocorrenciaAberta = primeiro(bruto.ocorrenciaAberta) === 'true' ? true : undefined;
  const paginaSolicitada = parsePagina(primeiro(bruto.page));
  const fila = await listarFilaOperacao({ status: statusAtivo, atrasado, ocorrenciaAberta, page: paginaSolicitada, retorno: '/operacao/pedidos' });
  const totalPaginas = Math.ceil(fila.total / Math.max(1, fila.size));
  if (fila.total > 0 && paginaSolicitada > totalPaginas) {
    const qs = new URLSearchParams();
    if (statusAtivo) qs.set('status', statusAtivo);
    if (atrasado) qs.set('atrasado', 'true');
    if (ocorrenciaAberta) qs.set('ocorrenciaAberta', 'true');
    qs.set('page', String(totalPaginas));
    redirect(`/operacao/pedidos?${qs.toString()}`);
  }
  return <div className="space-y-5"><header><h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">Fila de Pedidos</h1><p className="mt-1 text-sm text-muted-foreground">Pedidos priorizados do Pagamento aprovado mais antigo para o mais recente (FIFO).</p></header><FilaOperacao pedidos={fila.itens} statusAtivo={statusAtivo} atrasadoAtivo={Boolean(atrasado)} ocorrenciaAbertaAtiva={Boolean(ocorrenciaAberta)} paginaAtual={fila.page} totalItens={fila.total} itensPorPagina={fila.size} /></div>;
}
