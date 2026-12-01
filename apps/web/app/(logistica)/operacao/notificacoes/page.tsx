import type { Metadata } from 'next';
import { ListaNotificacoes } from '@/components/notificacoes/ListaNotificacoes';
import { exigirPapel } from '@/lib/dal';
import { listarNotificacoes } from '@/lib/notificacoes';
import { marcarNotificacaoLida, marcarTodasNotificacoesLidas } from '@/lib/notificacoes-actions';

export const metadata: Metadata = { title: 'Notificações — Operação Logística', description: 'Central de notificações do Operador Logístico da Volt Eletrônicos.' };
const primeiro = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export default async function OperacaoNotificacoesPage({ searchParams }: { searchParams: Promise<{ page?: string | string[]; apenasNaoLidas?: string | string[] }> }) {
  await exigirPapel('OPERADOR_LOGISTICO', { retorno: '/operacao/notificacoes' });
  const params = await searchParams, pageNum = Number(primeiro(params.page)), page = Number.isInteger(pageNum) && pageNum >= 1 ? pageNum : 1;
  const apenasNaoLidas = primeiro(params.apenasNaoLidas) === '1' || primeiro(params.apenasNaoLidas) === 'true';
  const dados = await listarNotificacoes({ page, apenasNaoLidas, retorno: '/operacao/notificacoes' });
  return <div className="mx-auto max-w-4xl"><ListaNotificacoes itens={dados.itens} page={dados.page} size={dados.size} total={dados.total} totalNaoLidas={dados.totalNaoLidas} caminhoBase="/operacao/notificacoes" apenasNaoLidas={apenasNaoLidas} rotas={{ pedido: '/operacao/pedidos' }} linkVazio={{ href: '/operacao/pedidos', rotulo: 'Ir para Fila de Pedidos' }} aoMarcarLida={marcarNotificacaoLida} aoMarcarTodas={marcarTodasNotificacoesLidas} /></div>;
}
