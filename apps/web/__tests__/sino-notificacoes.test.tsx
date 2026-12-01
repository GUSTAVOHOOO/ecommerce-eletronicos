import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ refresh: vi.fn(), obterUsuarioOpcional: vi.fn(), listarNotificacoes: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/lib/dal', () => ({ obterUsuarioOpcional: mocks.obterUsuarioOpcional }));
vi.mock('@/lib/notificacoes', () => ({ listarNotificacoes: mocks.listarNotificacoes }));

import { SinoAoVivo } from '@/components/notificacoes/SinoAoVivo';
import { SinoNotificacoes } from '@/components/notificacoes/SinoNotificacoes';
import type { NotificacaoSaida } from '@/lib/notificacoes';
import { URL_STREAM_SSE, type EventoSseSaida } from '@/lib/sse-cliente';

const [ID_1, ID_2, ID_3, PED_1] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174003', '123e4567-e89b-42d3-a456-426614174010'];
const NOTIF_1: NotificacaoSaida = { id: ID_1, tipo: 'STATUS_PEDIDO', titulo: 'Pedido pago', texto: 'Pagamento aprovado.', pedidoId: PED_1, produtoId: null, ocorrenciaId: null, lidaEm: null, criadoEm: '2026-11-30T10:00:00Z' };
const fazerEvento = (seq: number, extras: Partial<EventoSseSaida> = {}): EventoSseSaida => ({
  sequencia: seq, tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: PED_1, numeroPedido: 100042, statusNovo: 'EM_SEPARACAO',
  notificacaoId: ID_2, titulo: 'Pedido em separação', texto: 'Separando itens.', criadoEm: '2026-11-30T11:00:00Z', ...extras,
});
const instancias: FakeEventSource[] = [];
class FakeEventSource {
  static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSED = 2;
  readonly url: string; readyState = 0; fechado = false;
  private ouvintes = new Map<string, Set<(ev: Event) => void>>();
  constructor(url: string) { this.url = url; instancias.push(this); }
  addEventListener(tipo: string, fn: (ev: Event) => void) { const s = this.ouvintes.get(tipo) ?? new Set(); s.add(fn); this.ouvintes.set(tipo, s); }
  removeEventListener(tipo: string, fn: (ev: Event) => void) { this.ouvintes.get(tipo)?.delete(fn); }
  close() { this.fechado = true; this.readyState = 2; }
  emitirAbrir() { this.readyState = 1; for (const fn of [...(this.ouvintes.get('open') ?? [])]) fn(new Event('open')); }
  emitir(tipo: string, dados: unknown) { const data = JSON.stringify(dados); for (const fn of [...(this.ouvintes.get(tipo) ?? [])]) fn(new MessageEvent(tipo, { data })); }
}

beforeEach(() => { instancias.length = 0; vi.clearAllMocks(); vi.stubGlobal('EventSource', FakeEventSource); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('SinoNotificacoes e SinoAoVivo (M3-16)', () => {
  it('visitante não renderiza; autenticado mostra contador em aria-live; erro da API sem contador', async () => {
    mocks.obterUsuarioOpcional.mockResolvedValueOnce(null);
    expect(await SinoNotificacoes()).toBeNull();
    expect(mocks.listarNotificacoes).not.toHaveBeenCalled();

    mocks.obterUsuarioOpcional.mockResolvedValueOnce({ id: ID_1, papel: 'CLIENTE', nome: 'Ana' });
    mocks.listarNotificacoes.mockResolvedValueOnce({ itens: [NOTIF_1], page: 1, size: 5, total: 3, totalNaoLidas: 3 });
    const { unmount } = render(await SinoNotificacoes());
    expect(mocks.listarNotificacoes).toHaveBeenCalledWith({ size: 5 });
    const btn = screen.getByRole('button', { name: 'Notificações, 3 não lidas' });
    expect(btn.querySelector('[data-contador-notificacoes]')).toHaveAttribute('aria-live', 'polite');
    expect(btn).toHaveTextContent('3');
    unmount();

    mocks.obterUsuarioOpcional.mockResolvedValueOnce({ id: ID_1, papel: 'CLIENTE', nome: 'Ana' });
    mocks.listarNotificacoes.mockRejectedValueOnce(new Error('API offline'));
    const { unmount: unmountErro } = render(await SinoNotificacoes());
    expect(screen.getByRole('button', { name: 'Notificações' }).querySelector('[data-contador-notificacoes]')).toBeNull();
    unmountErro();
  });

  it('ilha SSE incrementa, deduplica, ignora 1ª abertura, recarrega na reconexão e cancela ao desmontar', () => {
    const { rerender, unmount } = render(<SinoAoVivo totalInicial={2} itensIniciais={[NOTIF_1]} />);
    const es = instancias[0]!;
    expect(es.url).toBe(URL_STREAM_SSE);
    act(() => { es.emitirAbrir(); });
    expect(mocks.refresh).not.toHaveBeenCalled();
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(10, { notificacaoId: ID_2 })); });
    expect(screen.getByRole('button', { name: 'Notificações, 3 não lidas' })).toHaveTextContent('3');
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(10, { notificacaoId: ID_2 })); es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(11, { notificacaoId: ID_2 })); });
    expect(screen.getByRole('button', { name: 'Notificações, 3 não lidas' })).toHaveTextContent('3');
    act(() => { es.emitirAbrir(); });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    rerender(<SinoAoVivo totalInicial={0} itensIniciais={[]} />);
    expect(screen.getByRole('button', { name: 'Notificações, 0 não lidas' })).toHaveTextContent('0');
    unmount();
    expect(es.fechado).toBe(true);
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(12, { notificacaoId: ID_3 })); });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it('abre popover sob demanda com últimas notificações e link Ver todas; Esc fecha e devolve foco', async () => {
    const u = userEvent.setup();
    render(<SinoAoVivo totalInicial={1} itensIniciais={[NOTIF_1]} caminhoNotificacoes="/notificacoes" rotaPedido="/pedidos" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => { instancias[0]!.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(20, { notificacaoId: ID_2 })); });
    const btn = screen.getByRole('button', { name: 'Notificações, 2 não lidas' });
    await u.click(btn);
    const dialog = await screen.findByRole('dialog', { name: 'Notificações recentes' });
    const itens = within(dialog).getAllByRole('listitem');
    expect(itens[0]).toHaveTextContent('Pedido em separação');
    expect(itens[1]).toHaveTextContent('Pedido pago');
    expect(within(dialog).getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/notificacoes');
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(btn).toHaveFocus();
  });

  it('para ADMINISTRADOR direciona Ver todas para /admin/notificacoes e Abrir Pedido para /admin/pedidos (DEF-03)', async () => {
    const u = userEvent.setup();
    mocks.obterUsuarioOpcional.mockResolvedValueOnce({ id: ID_1, papel: 'ADMINISTRADOR', nome: 'Camila' });
    mocks.listarNotificacoes.mockResolvedValueOnce({ itens: [NOTIF_1], page: 1, size: 5, total: 1, totalNaoLidas: 1 });
    const { unmount } = render(await SinoNotificacoes());
    const btn = await screen.findByRole('button', { name: 'Notificações, 1 não lida' });
    await u.click(btn);
    const dialog = await screen.findByRole('dialog', { name: 'Notificações recentes' });
    expect(within(dialog).getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', '/admin/notificacoes');
    expect(within(dialog).getByRole('link', { name: 'Abrir Pedido' })).toHaveAttribute('href', `/admin/pedidos/${PED_1}`);
    unmount();
  });
});
