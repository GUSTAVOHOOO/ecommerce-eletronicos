import type { Metadata } from 'next';
import Link from 'next/link';
import { PaginacaoExplicita } from '@/components/PaginacaoExplicita';
import { FormCupom } from '@/components/admin/FormCupom';
import { Badge } from '@/components/ui/badge';
import { formatarDataBr, listarCuponsAdmin, parsePaginaBusca, type CupomAdminSaida } from '@/lib/admin-cupons';
import { exigirPapel } from '@/lib/dal';
import { formatarCentavosBrl } from '@/lib/dinheiro';

export const metadata: Metadata = { title: 'Cupons — Painel do Administrador', description: 'Listagem, criação e regras de cupons de desconto (UC-ADM-05).' };
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();
const descTipo = (c: CupomAdminSaida) => c.tipo === 'PERCENTUAL' ? `${c.percentual ?? 0}%${c.tetoDescontoCentavos ? ` (teto ${formatarCentavosBrl(c.tetoDescontoCentavos)})` : ''}` : `${formatarCentavosBrl(c.valorCentavos ?? 0)} fixo`;
const descRegras = (c: CupomAdminSaida) => [c.acumulaComPromocao ? 'Acumula com promoção' : 'Não acumula com promoção', c.umUsoPorCliente ? '1 uso por cliente' : 'Múltiplos usos', c.valorMinimoPedidoCentavos ? `Mín. ${formatarCentavosBrl(c.valorMinimoPedidoCentavos)}` : null].filter(Boolean).join(' · ');
const situacao = (c: CupomAdminSaida): { rotulo: string; variant: 'success' | 'warning' | 'secondary' } => !c.ativo ? { rotulo: 'Desativado', variant: 'secondary' } : c.limiteUsos !== null && c.usos >= c.limiteUsos ? { rotulo: 'Esgotado', variant: 'warning' } : { rotulo: 'Ativo', variant: 'success' };
const BTN = 'tap inline-flex items-center justify-center rounded-lg border border-border-strong bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted', INPUT_F = 'min-h-12 w-full rounded-lg border border-input bg-card px-3 text-base text-foreground';

export default async function AdminCuponsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/cupons' });
  const bruto = await searchParams, busca = primeiro(bruto.busca) || undefined, ativoRaw = primeiro(bruto.ativo), ativo = ativoRaw === 'true' ? true : ativoRaw === 'false' ? false : undefined;
  const lista = await listarCuponsAdmin({ busca, ativo, page: parsePaginaBusca(bruto.page), retorno: '/admin/cupons' });
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">Cupons de desconto</h1><p className="mt-1 text-sm text-muted-foreground">Nunca incidem sobre o frete (RN-PRC-09). Após o primeiro uso, tipo e valor ficam travados (RN-PRC-15).</p></div>
      <FormCupom />
      <section aria-labelledby="h-lista-cupons" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3"><h2 id="h-lista-cupons" className="text-lg font-semibold text-foreground">Cupons cadastrados</h2><p aria-live="polite" className="num text-sm text-muted-foreground">Mostrando {lista.itens.length} de {lista.total} {lista.total === 1 ? 'cupom' : 'cupons'}</p></div>
        <form key={[busca ?? '', ativo === undefined ? '' : String(ativo)].join('|')} method="GET" action="/admin/cupons" aria-label="Filtros de cupons" className="grid gap-3 rounded-xl bg-card p-4 shadow-hairline sm:grid-cols-12"><div className="sm:col-span-6"><label htmlFor="busca-cupons" className="block text-sm font-medium text-foreground">Buscar por código</label><input id="busca-cupons" name="busca" type="search" defaultValue={busca ?? ''} placeholder="Ex.: VOLT10" className={`${INPUT_F} mt-1`} /></div><div className="sm:col-span-3"><label htmlFor="filtro-ativo-cupom" className="block text-sm font-medium text-foreground">Situação</label><select id="filtro-ativo-cupom" name="ativo" defaultValue={ativoRaw === 'true' || ativoRaw === 'false' ? ativoRaw : ''} className={`${INPUT_F} mt-1`}><option value="">Todos</option><option value="true">Ativos</option><option value="false">Desativados</option></select></div><div className="flex items-end gap-2 sm:col-span-3"><button type="submit" className="tap inline-flex items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">Filtrar</button><Link href="/admin/cupons" prefetch={false} className={BTN}>Limpar</Link></div></form>
        {lista.itens.length === 0 ? <p role="status" className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground shadow-hairline">Nenhum cupom encontrado.</p> : <div role="region" aria-label="Tabela de Cupons" tabIndex={0} className="overflow-x-auto rounded-xl bg-card shadow-hairline"><table className="w-full min-w-[780px] text-left text-sm"><thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-3 font-semibold">Código</th><th className="px-3 py-3 font-semibold">Tipo e valor</th><th className="px-3 py-3 font-semibold">Regras</th><th className="px-3 py-3 font-semibold">Validade</th><th className="px-3 py-3 font-semibold">Usos</th><th className="px-3 py-3 font-semibold">Situação</th><th className="px-3 py-3 font-semibold">Ação</th></tr></thead><tbody className="divide-y divide-border">{lista.itens.map((c) => { const st = situacao(c); return (<tr key={c.id}><td className="code px-3 py-3 font-bold"><Link href={`/admin/cupons/${c.id}`} prefetch={false} className="text-primary-text hover:underline">{c.codigo}</Link></td><td className="num px-3 py-3">{descTipo(c)}</td><td className="px-3 py-3 text-xs text-muted-foreground">{descRegras(c)}</td><td className="num px-3 py-3 text-xs whitespace-nowrap">{formatarDataBr(c.validoDe)} a {formatarDataBr(c.validoAte)}</td><td className="num px-3 py-3">{c.usos} / {c.limiteUsos ?? 'sem limite'}</td><td className="px-3 py-3"><Badge variant={st.variant}>{st.rotulo}</Badge></td><td className="px-3 py-3"><Link href={`/admin/cupons/${c.id}`} prefetch={false} className={BTN}>Detalhes</Link></td></tr>); })}</tbody></table></div>}
        <PaginacaoExplicita paginaAtual={lista.page} totalItens={lista.total} itensPorPagina={lista.size} caminhoBase="/admin/cupons" parametros={{ busca, ativo: ativo === undefined ? undefined : String(ativo) }} rotulo={{ singular: 'cupom', plural: 'cupons' }} />
      </section>
    </div>
  );
}
