import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navMocks = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: navMocks.refresh }) }));

import { AtualizadorPedidoAoVivo } from '@/components/pedido/AtualizadorPedidoAoVivo';
import { assinar, URL_STREAM_SSE, type EventoSseSaida } from '@/lib/sse-cliente';

const PED_A = '123e4567-e89b-42d3-a456-426614174010';
const PED_B = '123e4567-e89b-42d3-a456-426614174999';
const AGORA = '2026-11-30T10:00:00.000Z';

const fazerEvento = (seq: number, extras: Partial<EventoSseSaida> = {}): EventoSseSaida => ({
  sequencia: seq, tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: PED_A, numeroPedido: 100042, statusNovo: 'ENVIADO',
  titulo: 'Pedido #100042 enviado', texto: 'Seu pedido foi enviado.', criadoEm: AGORA, ...extras,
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
  emitir(tipo: string, dados: unknown) { const data = typeof dados === 'string' ? dados : JSON.stringify(dados); for (const fn of [...(this.ouvintes.get(tipo) ?? [])]) fn(new MessageEvent(tipo, { data })); }
}

const desassinaturas: Array<() => void> = [];
beforeEach(() => { instancias.length = 0; navMocks.refresh.mockReset(); vi.stubGlobal('EventSource', FakeEventSource); });
afterEach(() => { while (desassinaturas.length > 0) desassinaturas.pop()?.(); vi.unstubAllGlobals(); });

describe('AtualizadorPedidoAoVivo (M3-09)', () => {
  it('ignora eventos de outro pedido ou tipos irrelevantes e mantém região sr-only vazia', () => {
    const { container, unmount } = render(<AtualizadorPedidoAoVivo pedidoId={PED_A} />);
    expect(instancias).toHaveLength(1);
    const es = instancias[0]!;
    expect(es.url).toBe(URL_STREAM_SSE);
    const regiao = screen.getByRole('status');
    expect(regiao).toHaveAttribute('aria-live', 'polite');
    expect(regiao).toHaveClass('sr-only');
    expect(container.textContent).toBe('');

    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(1, { pedidoId: PED_B, statusNovo: 'ENVIADO' })); });
    act(() => { es.emitir('PAGAMENTO_RECUSADO', fazerEvento(2, { tipo: 'PAGAMENTO_RECUSADO', statusNovo: null })); });
    act(() => { es.emitir('OCORRENCIA_ABERTA', fazerEvento(3, { tipo: 'OCORRENCIA_ABERTA', statusNovo: null })); });
    expect(navMocks.refresh).not.toHaveBeenCalled();
    expect(regiao).toHaveTextContent('');
    unmount();
  });

  it('chama router.refresh uma vez, anuncia em aria-live sem roubar foco e deduplica por sequência', () => {
    const { unmount } = render(<><button type="button">Ação</button><AtualizadorPedidoAoVivo pedidoId={PED_A} /></>);
    const botao = screen.getByRole('button', { name: 'Ação' });
    botao.focus();
    const es = instancias[0]!;

    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(10, { statusNovo: 'ENVIADO' })); });
    expect(navMocks.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Status do pedido atualizado: Enviado.');
    expect(document.activeElement).toBe(botao);

    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(10, { statusNovo: 'ENVIADO' })); });
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(9, { statusNovo: 'PAGO' })); });
    expect(navMocks.refresh).toHaveBeenCalledTimes(1);

    act(() => { es.emitir('ESTORNO_CONCLUIDO', fazerEvento(11, { tipo: 'ESTORNO_CONCLUIDO', statusNovo: null })); });
    expect(navMocks.refresh).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toHaveTextContent('Estorno do pedido concluído.');
    expect(document.activeElement).toBe(botao);
    unmount();
  });

  it('não recarrega na primeira abertura, recarrega uma vez na reconexão e cancela ao desmontar', () => {
    const { unmount } = render(<AtualizadorPedidoAoVivo pedidoId={PED_A} />);
    const es = instancias[0]!;

    act(() => { es.emitirAbrir(); });
    expect(navMocks.refresh).not.toHaveBeenCalled();

    act(() => { es.emitirAbrir(); });
    expect(navMocks.refresh).toHaveBeenCalledTimes(1);

    unmount();
    expect(es.fechado).toBe(true);
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(20, { statusNovo: 'ENTREGUE' })); });
    expect(navMocks.refresh).toHaveBeenCalledTimes(1);
  });

  it('reutiliza o singleton já aberto sem recarregar no mount e recarrega só ao reconectar', () => {
    desassinaturas.push(assinar(vi.fn()));
    const es = instancias[0]!;
    es.emitirAbrir();

    const { unmount } = render(<AtualizadorPedidoAoVivo pedidoId={PED_A} />);
    expect(instancias).toHaveLength(1);
    expect(navMocks.refresh).not.toHaveBeenCalled();

    act(() => { es.emitirAbrir(); });
    expect(navMocks.refresh).toHaveBeenCalledTimes(1);

    unmount();
    expect(es.fechado).toBe(false);
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(30, { statusNovo: 'ENTREGUE' })); });
    expect(navMocks.refresh).toHaveBeenCalledTimes(1);
  });
});
