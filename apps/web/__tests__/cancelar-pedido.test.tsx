import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), headers: vi.fn(), fetch: vi.fn(), revalidatePath: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); } }), headers: mocks.headers }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
import { cancelarMeuPedido, type ResultadoCancelarPedido } from '@/app/(cliente)/pedidos/[id]/actions';
import { BotaoCancelarPedido } from '@/components/pedido/BotaoCancelarPedido';

const ID = '123e4567-e89b-42d3-a456-426614174010';
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers()); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Server Action cancelarMeuPedido (M3-10)', () => {
  it('rejeita id inválido sem chamar fetch nem revalidar', async () => {
    expect(await cancelarMeuPedido('nao-uuid')).toEqual({ ok: false, erro: 'Pedido inválido.' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
  it('cancela pedido com 200 e trata já cancelado (200) revalidando /pedidos e /pedidos/[id]', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: ID, status: 'CANCELADO' })).mockResolvedValueOnce(resJson({ id: ID, status: 'CANCELADO' }));
    expect(await cancelarMeuPedido(ID)).toEqual({ ok: true });
    expect(mocks.fetch.mock.calls[0]![0]).toBe(`http://api.test/v1/pedidos/${ID}/cancelamento`);
    expect(mocks.fetch.mock.calls[0]![1].method).toBe('POST');
    expect(mocks.fetch.mock.calls[0]![1].cache).toBe('no-store');
    expect(mocks.fetch.mock.calls[0]![1].headers.get('authorization')).toBe('Bearer jwt-cli');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/pedidos');
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/pedidos/${ID}`);
    expect(await cancelarMeuPedido(ID)).toEqual({ ok: true });
  });
  it('trata 409 com mensagem de não pode mais ser cancelado e revalida, além de 404 e 403', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson({ status: 409, codigo: 'TRANSICAO_INVALIDA', title: 'Conflito', detail: 'Já enviado' }, 409));
    const r409 = await cancelarMeuPedido(ID);
    expect(r409.ok).toBe(false);
    if (!r409.ok) expect(r409.erro).toMatch(/não pode mais ser cancelado/i);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/pedidos/${ID}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/pedidos');
    mocks.fetch.mockResolvedValueOnce(resJson({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Inexistente' }, 404));
    expect(await cancelarMeuPedido(ID)).toEqual({ ok: false, erro: 'Pedido não encontrado.' });
    mocks.fetch.mockResolvedValueOnce(resJson({ status: 403, codigo: 'ACESSO_NEGADO', title: '403', detail: 'Restrito' }, 403));
    await expect(cancelarMeuPedido(ID)).rejects.toThrow('REDIRECT:/acesso-negado');
  });
});

describe('BotaoCancelarPedido (M3-10)', () => {
  it.each(['ENVIADO', 'ENTREGUE', 'CANCELADO'] as const)('omite botão quando status é %s', (status) => {
    render(<BotaoCancelarPedido pedidoId={ID} numeroPedido={100042} status={status} totalCentavos={208900} />);
    expect(screen.queryByRole('button', { name: 'Cancelar Pedido' })).not.toBeInTheDocument();
  });
  it('foca no botão seguro ao abrir e Esc fecha devolvendo o foco ao gatilho', async () => {
    const u = userEvent.setup();
    render(<BotaoCancelarPedido pedidoId={ID} numeroPedido={100042} status="AGUARDANDO_PAGAMENTO" totalCentavos={15000} itens={[{ nome: 'Teclado Mecânico', quantidade: 1 }]} />);
    const gatilho = screen.getByRole('button', { name: 'Cancelar Pedido' });
    await u.click(gatilho);
    const dialogo = await screen.findByRole('alertdialog');
    expect(dialogo).toHaveTextContent(/estoque.*cupom/i);
    expect(dialogo).toHaveTextContent(/nada será cobrado/i);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Manter Pedido' })).toHaveFocus());
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(gatilho).toHaveFocus());
  });
  it('executa em 2 cliques com aria-busy, chama action uma vez e anuncia resultado em aria-live', async () => {
    const u = userEvent.setup();
    let resolver!: (r: ResultadoCancelarPedido) => void;
    const aoCancelar = vi.fn(() => new Promise<ResultadoCancelarPedido>((r) => { resolver = r; }));
    render(<BotaoCancelarPedido pedidoId={ID} numeroPedido={100042} status="EM_SEPARACAO" totalCentavos={208900} aoCancelar={aoCancelar} />);
    await u.click(screen.getByRole('button', { name: 'Cancelar Pedido' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(/estorno/i);
    const btnConfirmar = screen.getByRole('button', { name: 'Confirmar cancelamento' });
    expect(btnConfirmar).not.toBeDisabled();
    await u.click(btnConfirmar);
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    expect(aoCancelar).toHaveBeenCalledWith(ID);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancelando...' })).toHaveAttribute('aria-busy', 'true'));
    await u.click(screen.getByRole('button', { name: 'Cancelando...' }));
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    resolver({ ok: true });
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('status')).toHaveTextContent(/Pedido #100042 cancelado/i);
  });
  it('exibe mensagem de erro do 409 visível em alert', async () => {
    const u = userEvent.setup();
    const aoCancelar = vi.fn(async () => ({ ok: false as const, erro: 'Este pedido já foi enviado ou entregue e não pode mais ser cancelado.' }));
    render(<BotaoCancelarPedido pedidoId={ID} numeroPedido={100042} status="PAGO" totalCentavos={208900} aoCancelar={aoCancelar} />);
    await u.click(screen.getByRole('button', { name: 'Cancelar Pedido' }));
    await u.click(await screen.findByRole('button', { name: 'Confirmar cancelamento' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não pode mais ser cancelado/i);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
