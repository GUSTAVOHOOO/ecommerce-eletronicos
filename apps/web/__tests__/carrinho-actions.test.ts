import { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), set: vi.fn(), headers: vi.fn(), fetch: vi.fn(), revalidatePath: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string, o: unknown) => { mocks.set(n, v, o); if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); } }), headers: mocks.headers }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
import { adicionarItemCarrinho, atualizarItemCarrinho, removerItemCarrinho } from '@/app/(loja)/carrinho/actions';
import { BotaoAdicionarCarrinho } from '@/components/carrinho/BotaoAdicionarCarrinho';
import { QuantidadeItem } from '@/components/carrinho/QuantidadeItem';

const [ID_1, ID_CAR] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174099'];
const car = (tok: string | null = 'car-vis-1', q = 1) => ({
  id: ID_CAR, tokenVisitante: tok, subtotalCentavos: 10000 * q, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null, totalEstimadoCentavos: 10000 * q, avisos: [],
  itens: q > 0 ? [{ produtoId: ID_1, produtoNome: 'Mouse MX', produtoSlug: 'mouse-mx', imagemPrincipalUrl: null, quantidade: q, precoAnteriorCentavos: 10000, precoAtualCentavos: 10000, precoAlterado: false, subtotalCentavos: 10000 * q, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }] : [],
});
const res = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers()); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Server Actions do Carrinho (M2-06)', () => {
  it('visitante cria carrinho gravando cookie, depois altera e remove via X-Carrinho-Id com revalidatePath', async () => {
    mocks.fetch.mockResolvedValueOnce(res(car('car-novo-1', 2)));
    expect((await adicionarItemCarrinho({ produtoId: ID_1, quantidade: 2 })).ok).toBe(true);
    expect(mocks.fetch.mock.calls[0]![1].headers.has('authorization')).toBe(false);
    expect(mocks.fetch.mock.calls[0]![1].headers.has('x-carrinho-id')).toBe(false);
    expect(mocks.set).toHaveBeenCalledWith('__Host-carrinho', 'car-novo-1', expect.objectContaining({ httpOnly: true, secure: true, maxAge: 2592000 }));
    mocks.fetch.mockResolvedValueOnce(res(car('car-novo-1', 3))).mockResolvedValueOnce(res(car('car-novo-1', 0)));
    expect((await atualizarItemCarrinho({ produtoId: ID_1, quantidade: 3 })).ok).toBe(true);
    expect(mocks.fetch.mock.calls[1]![1].headers.get('x-carrinho-id')).toBe('car-novo-1');
    expect((await removerItemCarrinho(ID_1)).ok).toBe(true);
    expect(mocks.fetch.mock.calls[2]![1].method).toBe('DELETE');
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(6);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/carrinho');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/', 'layout');
  });
  it('cliente autenticado envia Bearer sem X-Carrinho-Id e não grava cookie de visitante', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli'); mocks.jar.set('__Host-carrinho', 'tok-antigo');
    mocks.fetch.mockResolvedValueOnce(res(car(null, 1)));
    expect((await adicionarItemCarrinho({ produtoId: ID_1 })).ok).toBe(true);
    expect(mocks.fetch.mock.calls[0]![1].headers.get('authorization')).toBe('Bearer jwt-cli');
    expect(mocks.fetch.mock.calls[0]![1].headers.has('x-carrinho-id')).toBe(false);
    expect(mocks.set).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/carrinho');
  });
  it('mapeia erros 409/422 via lib/erros-api.ts e barra entrada inválida sem chamar API', async () => {
    expect((await adicionarItemCarrinho({ produtoId: 'bad', quantidade: 1 })).ok).toBe(false);
    expect((await atualizarItemCarrinho({ produtoId: ID_1, quantidade: 0 })).ok).toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(res({ codigo: 'ESTOQUE_INSUFICIENTE', title: 'Conflito', detail: 'Mudou' }, 409));
    expect(await atualizarItemCarrinho({ produtoId: ID_1, quantidade: 4 })).toEqual({ ok: false, erro: 'A quantidade disponível mudou. Atualize o carrinho antes de continuar.', acao: { tipo: 'recarregar' } });
    mocks.fetch.mockResolvedValueOnce(res({ codigo: 'LIMITE_QUANTIDADE_PRODUTO', title: 'Limite', detail: 'Max' }, 409));
    expect(await adicionarItemCarrinho({ produtoId: ID_1, quantidade: 9 })).toEqual({ ok: false, erro: 'A quantidade excede o limite permitido para este produto.', errors: { quantidade: ['A quantidade excede o limite permitido para este produto.'] } });
    mocks.fetch.mockResolvedValueOnce(res({ codigo: 'VALIDACAO_ENTRADA', title: 'Inválido', detail: 'Erro', erros: [{ campo: 'quantidade', mensagem: 'Quantidade inválida.' }] }, 422));
    expect(await atualizarItemCarrinho({ produtoId: ID_1, quantidade: 8 })).toEqual({ ok: false, erro: 'Quantidade inválida.', errors: { quantidade: ['Quantidade inválida.'] } });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe('QuantidadeItem e BotaoAdicionarCarrinho (RNF-INT-13)', () => {
  it('altera (+/- e input) e remove em 1 ação sem botão Atualizar, trata erro 409 com aria-live e desativado', async () => {
    const u = userEvent.setup();
    mocks.jar.set('__Host-carrinho', 'car-vis-1');
    const { rerender } = render(createElement(QuantidadeItem, { produtoId: ID_1, produtoNome: 'Mouse MX', quantidade: 2, estoqueDisponivel: 5, produtoDesativado: false }));
    expect(screen.queryByRole('button', { name: /Atualizar/i })).not.toBeInTheDocument();
    mocks.fetch.mockResolvedValueOnce(res(car('car-vis-1', 3))).mockResolvedValueOnce(res(car('car-vis-1', 4)));
    await u.click(screen.getByRole('button', { name: 'Aumentar quantidade de Mouse MX' }));
    await waitFor(() => expect(JSON.parse(mocks.fetch.mock.calls[0]![1].body)).toEqual({ quantidade: 3 }));
    fireEvent.change(screen.getByLabelText('Alterar quantidade de Mouse MX'), { target: { value: '4' } });
    await waitFor(() => expect(JSON.parse(mocks.fetch.mock.calls[1]![1].body)).toEqual({ quantidade: 4 }));
    mocks.fetch.mockResolvedValueOnce(res({ codigo: 'ESTOQUE_INSUFICIENTE', title: 'Conflito', detail: 'Sem estoque' }, 409));
    await u.click(screen.getByRole('button', { name: 'Diminuir quantidade de Mouse MX' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent(/quantidade disponível mudou/i);
    expect(alerta.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    rerender(createElement(QuantidadeItem, { produtoId: ID_1, produtoNome: 'Mouse MX', quantidade: 2, estoqueDisponivel: 0, produtoDesativado: true }));
    expect(screen.getByRole('button', { name: 'Aumentar quantidade de Mouse MX' })).toBeDisabled();
    mocks.fetch.mockResolvedValueOnce(res(car('car-vis-1', 0)));
    await u.click(screen.getByRole('button', { name: 'Remover Mouse MX' }));
    await waitFor(() => expect(mocks.fetch.mock.calls[3]![1].method).toBe('DELETE'));
  });
  it('botão Adicionar ao Carrinho da PDP chama action e exibe confirmação com link ao Carrinho', async () => {
    const u = userEvent.setup();
    render(createElement(BotaoAdicionarCarrinho, { produtoId: ID_1 }));
    mocks.fetch.mockResolvedValueOnce(res(car('car-pdp-1', 1)));
    await u.click(screen.getByRole('button', { name: /Adicionar ao Carrinho/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/Produto adicionado ao Carrinho/i);
    expect(screen.getByRole('link', { name: 'Ver Carrinho' })).toHaveAttribute('href', '/carrinho');
  });
});
