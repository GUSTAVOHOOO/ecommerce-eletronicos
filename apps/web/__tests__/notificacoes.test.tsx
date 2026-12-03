import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), headers: vi.fn(), fetch: vi.fn(), revalidatePath: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); } }), headers: mocks.headers }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: mocks.notFound }));
import { ListaNotificacoes } from '@/components/notificacoes/ListaNotificacoes';
import { listarNotificacoes, type NotificacaoSaida } from '@/lib/notificacoes';
import { marcarNotificacaoLida, marcarTodasNotificacoesLidas } from '@/lib/notificacoes-actions';

const [ID_1, ID_2, PED_1] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174010'];
const NAO_LIDA: NotificacaoSaida = { id: ID_1, tipo: 'STATUS_PEDIDO', titulo: 'Pedido enviado', texto: 'Despachado via Jadlog.', pedidoId: PED_1, produtoId: null, ocorrenciaId: null, lidaEm: null, criadoEm: '2026-11-27T22:10:00Z' };
const LIDA: NotificacaoSaida = { id: ID_2, tipo: 'ESTORNO_CONCLUIDO', titulo: 'Estorno concluído', texto: 'Valor estornado.', pedidoId: null, produtoId: null, ocorrenciaId: null, lidaEm: '2026-11-27T20:00:00Z', criadoEm: '2026-11-27T19:00:00Z' };
const jsonRes = (b: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(b), { status, headers: status === 204 ? undefined : { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers()); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Notificações BFF, Actions e Lista (M3-04)', () => {
  it('listarNotificacoes envia no-store, Bearer e query; valida Zod e redireciona 401', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-ok');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ itens: [NAO_LIDA], page: 2, size: 20, total: 21, totalNaoLidas: 3 }));
    expect((await listarNotificacoes({ page: 2, apenasNaoLidas: true, retorno: '/notificacoes' })).totalNaoLidas).toBe(3);
    expect(mocks.fetch.mock.calls[0]![0]).toBe('http://api.test/v1/notificacoes?page=2&apenasNaoLidas=true');
    expect(mocks.fetch.mock.calls[0]![1].cache).toBe('no-store');
    expect(mocks.fetch.mock.calls[0]![1].headers.get('authorization')).toBe('Bearer jwt-ok');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ itens: [{ id: 'invalido' }] }));
    await expect(listarNotificacoes()).rejects.toThrow();
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'NAO_AUTENTICADO', title: '401', detail: 'Expirada' }, 401));
    await expect(listarNotificacoes({ retorno: '/notificacoes' })).rejects.toThrow('REDIRECT:/sessao-expirada?retorno=%2Fnotificacoes');
  });
  it('actions tratam sucesso, 404 sem quebrar e revalidam caminho permitido', async () => {
    expect(await marcarNotificacaoLida('invalido')).toEqual({ ok: false, erro: 'Notificação inválida.' });
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ ...NAO_LIDA, lidaEm: '2026-11-28T00:00:00Z' }));
    expect((await marcarNotificacaoLida(ID_1, '/operacao/notificacoes')).ok).toBe(true);
    expect(mocks.fetch.mock.calls[0]![1].method).toBe('PATCH');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/operacao/notificacoes');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Inacessível' }, 404));
    expect(await marcarNotificacaoLida(ID_2, '/externo')).toEqual({ ok: false, naoEncontrada: true, erro: 'Esta notificação não está mais disponível.' });
    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenLastCalledWith('/notificacoes');
    mocks.fetch.mockResolvedValueOnce(jsonRes(null, 204));
    expect(await marcarTodasNotificacoesLidas('/admin/notificacoes')).toEqual({ ok: true });
    expect(mocks.fetch.mock.calls[2]![1].method).toBe('POST');
    expect(mocks.revalidatePath).toHaveBeenLastCalledWith('/admin/notificacoes');
  });
  it('ListaNotificacoes distingue lida/não lida por texto, marca individual, trata 404, marca todas e pagina', async () => {
    const u = userEvent.setup();
    const aoMarcarLida = vi.fn().mockResolvedValueOnce({ ok: false as const, naoEncontrada: true, erro: 'Esta notificação não está mais disponível.' }).mockResolvedValueOnce({ ok: true as const, notificacao: { ...NAO_LIDA, lidaEm: '2026-11-28T00:00:00Z' } });
    const aoMarcarTodas = vi.fn().mockResolvedValue({ ok: true as const });
    render(<ListaNotificacoes itens={[NAO_LIDA, LIDA]} page={1} size={20} total={25} totalNaoLidas={2} caminhoBase="/notificacoes" rotas={{ pedido: '/pedidos' }} aoMarcarLida={aoMarcarLida} aoMarcarTodas={aoMarcarTodas} />);
    const itens = screen.getAllByRole('listitem');
    expect(within(itens[0]!).getByText('Não lida')).toBeInTheDocument();
    expect(within(itens[0]!).getByRole('link', { name: 'Abrir Pedido' })).toHaveAttribute('href', `/pedidos/${PED_1}`);
    expect(within(itens[1]!).getByText('Lida')).toBeInTheDocument();
    expect(within(itens[1]!).queryByRole('link')).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: /Marcar como lida: Pedido enviado/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('não está mais disponível');
    await u.click(screen.getByRole('button', { name: /Marcar como lida: Pedido enviado/i }));
    expect(await screen.findByRole('status')).toHaveTextContent('marcada como lida');
    expect(within(itens[0]!).getByText('Lida')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Marcar todas como lidas' }));
    expect(aoMarcarTodas).toHaveBeenCalledWith('/notificacoes');
    expect(screen.getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', '/notificacoes?page=2');
  });
  it('ListaNotificacoes exibe estado vazio com CTA', () => {
    render(<ListaNotificacoes itens={[]} page={1} size={20} total={0} totalNaoLidas={0} caminhoBase="/notificacoes" linkVazio={{ href: '/pedidos', rotulo: 'Ir para Meus Pedidos' }} />);
    expect(screen.getByText('Você ainda não tem notificações')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Meus Pedidos' })).toHaveAttribute('href', '/pedidos');
    expect(screen.getByRole('button', { name: 'Marcar todas como lidas' })).toBeDisabled();
  });
});
