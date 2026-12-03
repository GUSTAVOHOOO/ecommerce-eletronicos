// [UC-COM-08] [RN-NOT-01] [D-27] [ADR-0006] Sino de Notificações (Server Component: 0 B de JS para visitante).
import { Bell } from 'lucide-react';
import { SinoCarregador } from '@/components/notificacoes/SinoCarregador';
import { obterUsuarioOpcional } from '@/lib/dal';
import { listarNotificacoes, type NotificacaoSaida } from '@/lib/notificacoes';

const CAMINHO = { CLIENTE: '/notificacoes', OPERADOR_LOGISTICO: '/operacao/notificacoes', ADMINISTRADOR: '/admin/notificacoes' } as const;
const ROTA_PEDIDO = { CLIENTE: '/pedidos', OPERADOR_LOGISTICO: '/operacao/pedidos', ADMINISTRADOR: '/admin/pedidos' } as const;

export async function SinoNotificacoes() {
  let usuario: Awaited<ReturnType<typeof obterUsuarioOpcional>> = null;
  try { usuario = await obterUsuarioOpcional({ permitirTrocaSenhaObrigatoria: true }); } catch { usuario = null; }
  if (!usuario) return null;
  let totalNaoLidas: number | null = null, itens: NotificacaoSaida[] = [];
  try { const res = await listarNotificacoes({ size: 5 }); totalNaoLidas = res.totalNaoLidas; itens = res.itens; } catch { totalNaoLidas = null; }
  const icone = <Bell aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.75} />;
  const rotulo = totalNaoLidas === null ? 'Notificações' : totalNaoLidas === 1 ? 'Notificações, 1 não lida' : `Notificações, ${totalNaoLidas} não lidas`;
  const fallback = <button type="button" aria-label={rotulo} className="tap relative inline-flex items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium text-foreground">{icone}{totalNaoLidas !== null && <span data-contador-notificacoes aria-live="polite" aria-atomic="true" className={`num inline-flex min-w-[1.5rem] items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${totalNaoLidas > 0 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{totalNaoLidas}</span>}</button>;
  return <SinoCarregador fallback={fallback} icone={icone} totalInicial={totalNaoLidas} itensIniciais={itens} caminhoNotificacoes={CAMINHO[usuario.papel]} rotaPedido={ROTA_PEDIDO[usuario.papel]} />;
}
