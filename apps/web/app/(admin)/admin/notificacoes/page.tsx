import type { Metadata } from 'next';
import { ListaNotificacoes } from '@/components/notificacoes/ListaNotificacoes';
import { exigirPapel } from '@/lib/dal';
import { listarNotificacoes } from '@/lib/notificacoes';
import { marcarNotificacaoLida, marcarTodasNotificacoesLidas } from '@/lib/notificacoes-actions';

export const metadata: Metadata = { title: 'Notificações — Painel do Administrador', description: 'Central de notificações do Administrador da Volt Eletrônicos.' };
const primeiro = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export default async function AdminNotificacoesPage({ searchParams }: { searchParams: Promise<{ page?: string | string[]; apenasNaoLidas?: string | string[] }> }) {
  await exigirPapel('ADMINISTRADOR', { retorno: '/admin/notificacoes' });
  const params = await searchParams, pageNum = Number(primeiro(params.page)), page = Number.isInteger(pageNum) && pageNum >= 1 ? pageNum : 1;
  const apenasNaoLidas = primeiro(params.apenasNaoLidas) === '1' || primeiro(params.apenasNaoLidas) === 'true';
  const dados = await listarNotificacoes({ page, apenasNaoLidas, retorno: '/admin/notificacoes' });
  return <div className="mx-auto max-w-4xl"><ListaNotificacoes itens={dados.itens} page={dados.page} size={dados.size} total={dados.total} totalNaoLidas={dados.totalNaoLidas} caminhoBase="/admin/notificacoes" apenasNaoLidas={apenasNaoLidas} aoMarcarLida={marcarNotificacaoLida} aoMarcarTodas={marcarTodasNotificacoesLidas} /></div>;
}
