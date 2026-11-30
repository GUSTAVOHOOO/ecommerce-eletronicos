import { act, render, renderHook, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusPagamento } from '@/components/pagamento/StatusPagamento';
import { useEventosPedido } from '@/components/pagamento/useEventosPedido';
import { assinar, URL_STREAM_SSE, type EventoSseSaida } from '@/lib/sse-cliente';

const PED_A = '123e4567-e89b-42d3-a456-426614174000', PED_B = '123e4567-e89b-42d3-a456-426614174999', AGORA = '2026-11-30T10:00:00.000Z';
const PIX_PENDENTE = {
  id: '223e4567-e89b-42d3-a456-426614174001', pedidoId: PED_A, forma: 'PIX' as const, status: 'PENDENTE' as const,
  valorCentavos: 18990, parcelas: 1, cartaoBandeira: null, cartaoUltimos4: null,
  pixCopiaECola: '00020126580014BR.GOV.BCB.PIX0136teste6304ABCD', boletoLinhaDigitavel: null,
  expiraEm: '2026-11-30T10:30:00.000Z', motivoRecusa: null, aprovadoEm: null, criadoEm: AGORA,
};
const fazerEvento = (seq: number, extras: Partial<EventoSseSaida> = {}): EventoSseSaida => ({
  sequencia: seq, tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: PED_A, numeroPedido: 100042,
  statusNovo: 'PAGO', titulo: 'Pedido #100042 pago', texto: 'Pagamento aprovado.', criadoEm: AGORA, ...extras,
});

const instancias: FakeEventSource[] = [];
class FakeEventSource {
  static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSED = 2;
  readonly url: string; readyState = 1; fechado = false;
  private ouvintes = new Map<string, Set<(ev: MessageEvent) => void>>();
  constructor(url: string) { this.url = url; instancias.push(this); }
  addEventListener(tipo: string, fn: (ev: MessageEvent) => void) {
    const conj = this.ouvintes.get(tipo) ?? new Set();
    conj.add(fn); this.ouvintes.set(tipo, conj);
  }
  removeEventListener(tipo: string, fn: (ev: MessageEvent) => void) { this.ouvintes.get(tipo)?.delete(fn); }
  close() { this.fechado = true; this.readyState = 2; }
  emitir(tipo: string, dados: unknown) {
    const data = typeof dados === 'string' ? dados : JSON.stringify(dados);
    for (const fn of [...(this.ouvintes.get(tipo) ?? [])]) fn(new MessageEvent(tipo, { data }));
  }
}

const desassinaturas: Array<() => void> = [];
const assinarSeguro = (cb: (ev: EventoSseSaida) => void) => { const d = assinar(cb); desassinaturas.push(d); return d; };
beforeEach(() => { instancias.length = 0; vi.stubGlobal('EventSource', FakeEventSource); });
afterEach(() => { while (desassinaturas.length > 0) desassinaturas.pop()?.(); vi.unstubAllGlobals(); });

describe('sse-cliente e StatusPagamento ao vivo (M2-21)', () => {
  it('mantém uma única conexão para dois assinantes e fecha só quando o último sai', () => {
    const cb1 = vi.fn(), cb2 = vi.fn();
    const des1 = assinarSeguro(cb1), des2 = assinarSeguro(cb2);
    expect(instancias).toHaveLength(1);
    const es = instancias[0]!;
    expect(es.url).toBe(URL_STREAM_SSE);
    es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(1));
    expect([cb1.mock.calls.length, cb2.mock.calls.length]).toEqual([1, 1]);
    des1(); des1();
    expect(es.fechado).toBe(false);
    es.emitir('ESTORNO_CONCLUIDO', fazerEvento(2, { tipo: 'ESTORNO_CONCLUIDO', statusNovo: null }));
    expect([cb1.mock.calls.length, cb2.mock.calls.length]).toEqual([1, 2]);
    des2();
    expect(es.fechado).toBe(true);
    const des3 = assinarSeguro(vi.fn());
    expect(instancias).toHaveLength(2);
    des3();
    expect(instancias[1]!.fechado).toBe(true);
  });

  it('deduplica por sequência (<= última vista) e ignora payloads malformados', () => {
    const cb = vi.fn<(ev: EventoSseSaida) => void>();
    assinarSeguro(cb);
    const es = instancias[0]!;
    es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(10));
    es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(10));
    es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(8));
    es.emitir('PEDIDO_STATUS_ALTERADO', '{json-invalido');
    es.emitir('PEDIDO_STATUS_ALTERADO', { sequencia: 11, tipo: 'DESCONHECIDO' });
    es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(11));
    expect(cb.mock.calls.map(([e]) => e.sequencia)).toEqual([10, 11]);
  });

  it('useEventosPedido filtra pelo pedidoId e encerra a assinatura ao desmontar', () => {
    const aoReceber = vi.fn();
    const { unmount } = renderHook(() => useEventosPedido(PED_A, aoReceber));
    const es = instancias[0]!;
    es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(1, { pedidoId: PED_B }));
    es.emitir('ESTOQUE_MINIMO_ATINGIDO', fazerEvento(2, { tipo: 'ESTOQUE_MINIMO_ATINGIDO', pedidoId: null, statusNovo: null }));
    es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(3, { pedidoId: PED_A }));
    expect(aoReceber).toHaveBeenCalledTimes(1);
    expect(aoReceber).toHaveBeenCalledWith(expect.objectContaining({ sequencia: 3, pedidoId: PED_A }));
    unmount();
    expect(es.fechado).toBe(true);
  });

  it('StatusPagamento troca status para PAGO com anúncio em aria-live="polite" e ignora outros pedidos', () => {
    const { container, unmount } = render(createElement(StatusPagamento, {
      pedidoId: PED_A, numeroPedido: 100042, statusInicial: 'AGUARDANDO_PAGAMENTO',
      formaPagamento: 'PIX', totalCentavos: 18990, pagamentoAtual: PIX_PENDENTE, agoraServidor: AGORA,
    }));
    const regiaoViva = container.querySelector('[aria-live="polite"]');
    expect(regiaoViva).toHaveTextContent('');
    const es = instancias[0]!;
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(1, { pedidoId: PED_B, statusNovo: 'PAGO' })); });
    act(() => { es.emitir('PAGAMENTO_RECUSADO', fazerEvento(2, { tipo: 'PAGAMENTO_RECUSADO', pedidoId: PED_A, statusNovo: null })); });
    expect(regiaoViva).toHaveTextContent('');
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', fazerEvento(3, { pedidoId: PED_A, statusNovo: 'PAGO' })); });
    expect(regiaoViva).toHaveTextContent('Pagamento aprovado');
    expect(screen.getByRole('heading', { name: /Tudo certo! Seu Pedido está Pago/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver comprovante/i })).toHaveAttribute('href', `/pedidos/${PED_A}/comprovante`);
    expect(screen.queryByRole('img', { name: /QR Code/i })).not.toBeInTheDocument();
    unmount();
    expect(es.fechado).toBe(true);
  });
});
