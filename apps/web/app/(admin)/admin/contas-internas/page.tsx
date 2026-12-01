import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { GestorContasInternas } from '@/components/admin/GestorContasInternas';
import { listarContasInternasAdmin, papelInternoSchema, parsePaginaContas } from '@/lib/admin-contas';
import { exigirPapel } from '@/lib/dal';

export const metadata: Metadata = { title: 'Contas internas — Painel do Administrador', description: 'Gerencie contas de Administrador e Operador Logístico (UC-ADM-07).' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const INPUT_F = 'min-h-12 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground';

export default async function AdminContasInternasPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> } = {}) {
  const usuarioAtual = await exigirPapel('ADMINISTRADOR', { retorno: '/admin/contas-internas' });
  const bruto = (await searchParams) ?? {}, papel = papelInternoSchema.safeParse(primeiro(bruto.papel)).data, ativoRaw = primeiro(bruto.ativo), ativo = ativoRaw === 'true' ? true : ativoRaw === 'false' ? false : undefined;
  const lista = await listarContasInternasAdmin({ papel, ativo, page: parsePaginaContas(bruto.page), retorno: '/admin/contas-internas' });
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Contas internas</h1><p className="mt-1 text-sm text-muted-foreground">Apenas Administradores e Operadores Logísticos. Contas nunca são excluídas; alterar papel ou desativar encerra sessões imediatamente (RN-CON-07).</p></div>
      <form key={[papel ?? '', ativo === undefined ? '' : String(ativo)].join('|')} method="GET" action="/admin/contas-internas" aria-label="Filtros de contas internas" className="grid gap-3 rounded-xl bg-card p-4 shadow-hairline sm:grid-cols-12"><div className="sm:col-span-5"><label htmlFor="filtro-papel" className="block text-sm font-medium text-foreground">Papel</label><select id="filtro-papel" name="papel" defaultValue={papel ?? ''} className={`${INPUT_F} mt-1`}><option value="">Todos</option><option value="ADMINISTRADOR">Administrador</option><option value="OPERADOR_LOGISTICO">Operador Logístico</option></select></div><div className="sm:col-span-4"><label htmlFor="filtro-situacao" className="block text-sm font-medium text-foreground">Situação</label><select id="filtro-situacao" name="ativo" defaultValue={ativo === undefined ? '' : String(ativo)} className={`${INPUT_F} mt-1`}><option value="">Todas</option><option value="true">Ativas</option><option value="false">Desativadas</option></select></div><div className="flex items-end gap-2 sm:col-span-3"><button type="submit" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Filtrar</button><Link href="/admin/contas-internas" prefetch={false} className="tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-sm font-medium text-foreground hover:bg-muted">Limpar</Link></div></form>
      <GestorContasInternas key={`${lista.page}-${papel ?? ''}-${ativo === undefined ? '' : String(ativo)}`} contasIniciais={lista.itens} usuarioAtualId={usuarioAtual.id} />
      <PaginacaoExplicita paginaAtual={lista.page} totalItens={lista.total} itensPorPagina={lista.size} caminhoBase="/admin/contas-internas" parametros={{ papel, ativo: ativo === undefined ? undefined : String(ativo) }} rotulo={{ singular: 'conta interna', plural: 'contas internas' }} />
    </div>
  );
}
