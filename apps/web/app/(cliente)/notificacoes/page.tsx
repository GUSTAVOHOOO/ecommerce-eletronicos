import type { Metadata } from 'next';
import { CabecalhoVitrine } from '@/components/CabecalhoVitrine';
import { ListaNotificacoes } from '@/components/notificacoes/ListaNotificacoes';
import { exigirPapel } from '@/lib/dal';
import { listarNotificacoes } from '@/lib/notificacoes';
import { marcarNotificacaoLida, marcarTodasNotificacoesLidas } from '@/lib/notificacoes-actions';

export const metadata: Metadata = { title: 'Central de Notificações — Volt Eletrônicos' };
const primeiro = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);

export default async function NotificacoesPage({ searchParams }: { searchParams: Promise<{ page?: string | string[]; apenasNaoLidas?: string | string[] }> }) {
  await exigirPapel('CLIENTE', { retorno: '/notificacoes' });
  const params = await searchParams, pageNum = Number(primeiro(params.page)), page = Number.isInteger(pageNum) && pageNum >= 1 ? pageNum : 1;
  const apenasNaoLidas = primeiro(params.apenasNaoLidas) === '1' || primeiro(params.apenasNaoLidas) === 'true';
  const dados = await listarNotificacoes({ page, apenasNaoLidas, retorno: '/notificacoes' });
  return (<><CabecalhoVitrine rotaAtiva="conta" clienteLogado /><main id="conteudo" className="mx-auto max-w-4xl px-3 py-6 sm:px-4"><ListaNotificacoes itens={dados.itens} page={dados.page} size={dados.size} total={dados.total} totalNaoLidas={dados.totalNaoLidas} caminhoBase="/notificacoes" apenasNaoLidas={apenasNaoLidas} rotas={{ pedido: '/pedidos' }} linkVazio={{ href: '/pedidos', rotulo: 'Ir para Meus Pedidos' }} aoMarcarLida={marcarNotificacaoLida} aoMarcarTodas={marcarTodasNotificacoesLidas} /></main></>);
}
