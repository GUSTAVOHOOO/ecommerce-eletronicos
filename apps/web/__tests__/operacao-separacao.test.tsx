import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), headers: vi.fn(), fetch: vi.fn(), revalidatePath: vi.fn(), refresh: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); } }), headers: mocks.headers }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh }) }));
import { iniciarSeparacao, type ResultadoIniciarSeparacao } from '@/app/(logistica)/operacao/pedidos/actions';
import { AtualizadorFilaAoVivo } from '@/components/operacao/AtualizadorFilaAoVivo';
import { BotaoIniciarSeparacao } from '@/components/operacao/BotaoIniciarSeparacao';
import { URL_STREAM_SSE, type EventoSseSaida } from '@/lib/sse-cliente';

const ID = '123e4567-e89b-42d3-a456-426614174010';
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const ev = (seq: number, extras: Partial<EventoSseSaida> = {}): EventoSseSaida => ({ sequencia: seq, tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: ID, numeroPedido: 415, statusNovo: 'PAGO', titulo: 'Novo pedido', texto: 'Pago', criadoEm: '2026-11-30T10:00:00Z', ...extras });
const instancias: FakeES[] = [];
class FakeES {
  static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSED = 2;
  readonly url: string; readyState = 0; fechado = false;
  private ouvintes = new Map<string, Set<(e: Event) => void>>();
  constructor(url: string) { this.url = url; instancias.push(this); }
  addEventListener(t: string, fn: (e: Event) => void) { (this.ouvintes.get(t) ?? this.ouvintes.set(t, new Set()).get(t)!).add(fn); }
  removeEventListener(t: string, fn: (e: Event) => void) { this.ouvintes.get(t)?.delete(fn); }
  close() { this.fechado = true; this.readyState = 2; }
  abrir() { this.readyState = 1; for (const fn of [...(this.ouvintes.get('open') ?? [])]) fn(new Event('open')); }
  emitir(t: string, d: unknown) { for (const fn of [...(this.ouvintes.get(t) ?? [])]) fn(new MessageEvent(t, { data: JSON.stringify(d) })); }
}

beforeEach(() => { vi.clearAllMocks(); instancias.length = 0; mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers()); vi.stubGlobal('fetch', mocks.fetch); vi.stubGlobal('EventSource', FakeES); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Fila ao vivo e iniciar separação (M3-17)', () => {
  it('ilha anuncia PAGO sem roubar foco, recarrega em status da fila, ignora irrelevantes e trata reconexão/desmontagem', () => {
    const { unmount } = render(<><button type="button">Foco</button><AtualizadorFilaAoVivo /></>);
    const btn = screen.getByRole('button', { name: 'Foco' }); btn.focus();
    const es = instancias[0]!;
    expect(es.url).toBe(URL_STREAM_SSE);
    act(() => { es.abrir(); es.emitir('PAGAMENTO_RECUSADO', ev(1, { tipo: 'PAGAMENTO_RECUSADO', statusNovo: null })); es.emitir('PEDIDO_STATUS_ALTERADO', ev(2, { statusNovo: 'ENTREGUE' })); });
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('');
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', ev(3, { statusNovo: 'PAGO', numeroPedido: 415 })); });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('status')).toHaveTextContent('Novo pedido pago na fila: #415.');
    expect(document.activeElement).toBe(btn);
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', ev(4, { statusNovo: 'EM_SEPARACAO' })); es.emitir('PEDIDO_STATUS_ALTERADO', ev(5, { statusNovo: 'ENVIADO' })); es.emitir('PEDIDO_STATUS_ALTERADO', ev(6, { statusNovo: 'CANCELADO' })); es.abrir(); });
    expect(mocks.refresh).toHaveBeenCalledTimes(5);
    unmount();
    expect(es.fechado).toBe(true);
    act(() => { es.emitir('PEDIDO_STATUS_ALTERADO', ev(7, { statusNovo: 'PAGO' })); });
    expect(mocks.refresh).toHaveBeenCalledTimes(5);
  });
  it('action valida UUID, trata sucesso, 409 corrida, 409 ocorrência, 404 e 403', async () => {
    expect(await iniciarSeparacao('nao-uuid')).toEqual({ ok: false, erro: 'Pedido inválido.' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: ID, status: 'EM_SEPARACAO' }))
      .mockResolvedValueOnce(resJson({ status: 409, codigo: 'TRANSICAO_INVALIDA', title: '409', detail: 'Em separação' }, 409))
      .mockResolvedValueOnce(resJson({ status: 409, codigo: 'PEDIDO_COM_OCORRENCIA_ABERTA', title: '409', detail: 'Ocorrência' }, 409))
      .mockResolvedValueOnce(resJson({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Ausente' }, 404))
      .mockResolvedValueOnce(resJson({ status: 403, codigo: 'ACESSO_NEGADO', title: '403', detail: 'Restrito' }, 403));
    expect(await iniciarSeparacao(ID)).toEqual({ ok: true });
    expect(mocks.fetch.mock.calls[0]![0]).toBe(`http://api.test/v1/operacao/pedidos/${ID}/separacao`);
    expect(await iniciarSeparacao(ID)).toEqual({ ok: false, erro: 'Outro operador já iniciou a separação deste pedido.' });
    expect(await iniciarSeparacao(ID)).toEqual({ ok: false, erro: 'Pedido com ocorrência aberta: resolva antes de separar.' });
    expect(await iniciarSeparacao(ID)).toEqual({ ok: false, erro: 'Pedido não encontrado.' });
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(8);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/operacao/pedidos');
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/operacao/pedidos/${ID}`);
    await expect(iniciarSeparacao(ID)).rejects.toThrow('REDIRECT:/acesso-negado');
  });
  it('botão ausente em EM_SEPARACAO/ocorrência aberta, usa aria-busy e exibe sucesso ou erro em aria-live', async () => {
    const u = userEvent.setup();
    const { rerender } = render(<BotaoIniciarSeparacao pedidoId={ID} numeroPedido={381} status="EM_SEPARACAO" temOcorrenciaAberta={false} />);
    expect(screen.queryByRole('button', { name: 'Iniciar separação' })).not.toBeInTheDocument();
    rerender(<BotaoIniciarSeparacao pedidoId={ID} numeroPedido={381} status="PAGO" temOcorrenciaAberta={true} />);
    expect(screen.queryByRole('button', { name: 'Iniciar separação' })).not.toBeInTheDocument();
    let resolver!: (r: ResultadoIniciarSeparacao) => void;
    const aoIniciar = vi.fn(() => new Promise<ResultadoIniciarSeparacao>((r) => { resolver = r; }));
    rerender(<BotaoIniciarSeparacao pedidoId={ID} numeroPedido={381} status="PAGO" temOcorrenciaAberta={false} aoIniciar={aoIniciar} />);
    const botao = screen.getByRole('button', { name: 'Iniciar separação' });
    expect(botao).not.toBeDisabled();
    await u.click(botao);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Iniciando...' })).toHaveAttribute('aria-busy', 'true'));
    await u.click(screen.getByRole('button', { name: 'Iniciando...' }));
    expect(aoIniciar).toHaveBeenCalledTimes(1);
    resolver({ ok: true });
    expect(await screen.findByText('Separação iniciada para o Pedido #381.')).toHaveAttribute('aria-live', 'polite');
    rerender(<BotaoIniciarSeparacao pedidoId={ID} numeroPedido={381} status="PAGO" temOcorrenciaAberta={false} aoIniciar={vi.fn(async () => ({ ok: false as const, erro: 'Outro operador já iniciou a separação deste pedido.' }))} />);
    await u.click(screen.getByRole('button', { name: 'Iniciar separação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Outro operador já iniciou a separação deste pedido.');
  });
});
