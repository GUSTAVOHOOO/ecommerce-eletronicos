import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), headers: vi.fn(), fetch: vi.fn(), revalidatePath: vi.fn(), push: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); }, delete: (n: string) => { mocks.jar.delete(n); } }), headers: mocks.headers }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: mocks.notFound, useRouter: () => ({ push: mocks.push }) }));
import { alternarListaDesejos, moverParaCarrinho, removerDaListaDesejos } from '@/app/(cliente)/lista-desejos/actions';
import { BotaoDesejosCard } from '@/components/AcoesCardProduto';
import { GradeListaDesejos } from '@/components/lista-desejos/GradeListaDesejos';
import { idsNaListaDesejos, listarListaDesejos, type ItemListaDesejosSaida } from '@/lib/lista-desejos';

const [ID_1, ID_2, ID_3] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174003'];
const [P_1, P_2, P_3] = ['223e4567-e89b-42d3-a456-426614174001', '223e4567-e89b-42d3-a456-426614174002', '223e4567-e89b-42d3-a456-426614174003'];
const ATIVO: ItemListaDesejosSaida = { id: ID_1, produtoId: P_1, produtoNome: 'Notebook ProBook X16', produtoSlug: 'notebook-probook-x16', imagemPrincipalUrl: '/imagens/nb.webp', precoAtualCentavos: 429900, produtoDesativado: false, emEstoque: true, adicionadoEm: '2026-11-28T10:00:00Z' };
const DESATIVADO: ItemListaDesejosSaida = { id: ID_2, produtoId: P_2, produtoNome: 'Teclado Legado', produtoSlug: 'teclado-legado', imagemPrincipalUrl: null, precoAtualCentavos: 29900, produtoDesativado: true, emEstoque: true, adicionadoEm: '2026-11-27T10:00:00Z' };
const ESGOTADO: ItemListaDesejosSaida = { id: ID_3, produtoId: P_3, produtoNome: 'Monitor 4K Ultra', produtoSlug: 'monitor-4k-ultra', imagemPrincipalUrl: '/imagens/mon.webp', precoAtualCentavos: 219900, produtoDesativado: false, emEstoque: false, adicionadoEm: '2026-11-26T10:00:00Z' };
const CARRINHO_OK = { id: ID_1, tokenVisitante: null, itens: [], subtotalCentavos: 429900, descontoCupomCentavos: 0, cupomAplicado: null, freteSimulado: null, totalEstimadoCentavos: 429900, avisos: [] };
const jsonRes = (b: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(b), { status, headers: status === 204 ? undefined : { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers()); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Lista de Desejos BFF, Actions e Grade (M3-12)', () => {
  it('listarListaDesejos envia no-store, Bearer e page; valida Zod e redireciona 401', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ itens: [ATIVO], page: 2, size: 20, total: 21 }));
    expect((await listarListaDesejos({ page: 2 })).total).toBe(21);
    expect(mocks.fetch.mock.calls[0]![0]).toBe('http://api.test/v1/lista-desejos?page=2');
    expect(mocks.fetch.mock.calls[0]![1].cache).toBe('no-store');
    expect(mocks.fetch.mock.calls[0]![1].headers.get('authorization')).toBe('Bearer jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ itens: [{ id: 'invalido' }] }));
    await expect(listarListaDesejos()).rejects.toThrow();
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'NAO_AUTENTICADO', title: '401', detail: 'Expirada' }, 401));
    await expect(listarListaDesejos()).rejects.toThrow('REDIRECT:/sessao-expirada?retorno=%2Flista-desejos');
  });
  it('removerDaListaDesejos valida UUID, remove com revalidação e trata 404 sem notFound', async () => {
    expect(await removerDaListaDesejos('invalido')).toEqual({ ok: false, erro: 'Produto inválido.' });
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes(null, 204));
    expect(await removerDaListaDesejos(P_1)).toEqual({ ok: true });
    expect(mocks.fetch.mock.calls[0]![0]).toBe(`http://api.test/v1/lista-desejos/itens/${P_1}`);
    expect(mocks.fetch.mock.calls[0]![1].method).toBe('DELETE');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/lista-desejos');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Ausente' }, 404));
    expect(await removerDaListaDesejos(P_2)).toEqual({ ok: false, naoEncontrado: true, erro: 'Este produto não está mais na sua Lista de Desejos.' });
    expect(mocks.notFound).not.toHaveBeenCalled();
  });
  it('moverParaCarrinho adiciona ao carrinho e remove da lista; bloqueia desativado/esgotado e preserva item em erro do carrinho', async () => {
    expect(await moverParaCarrinho(P_2, { produtoDesativado: true, emEstoque: true })).toEqual({ ok: false, erro: 'Este produto está indisponível e não pode ser movido para o carrinho.' });
    expect(await moverParaCarrinho(P_3, { produtoDesativado: false, emEstoque: false })).toEqual({ ok: false, erro: 'Este produto está esgotado e não pode ser movido para o carrinho.' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes(CARRINHO_OK)).mockResolvedValueOnce(jsonRes(null, 204));
    expect(await moverParaCarrinho(P_1, { produtoDesativado: false, emEstoque: true })).toEqual({ ok: true });
    expect(mocks.fetch.mock.calls[0]![0]).toBe('http://api.test/v1/carrinho/itens');
    expect(mocks.fetch.mock.calls[1]![0]).toBe(`http://api.test/v1/lista-desejos/itens/${P_1}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/carrinho');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/lista-desejos');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'ESTOQUE_INSUFICIENTE', title: '409', detail: 'Sem estoque' }, 409));
    expect((await moverParaCarrinho(P_1)).ok).toBe(false);
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
  });
  it('GradeListaDesejos renderiza ativo, desativado e esgotado com ações, contador N de 100 e paginação', async () => {
    const u = userEvent.setup();
    const aoMover = vi.fn().mockResolvedValueOnce({ ok: false as const, erro: 'Falha ao adicionar.' }).mockResolvedValueOnce({ ok: true as const });
    const aoRemover = vi.fn().mockResolvedValue({ ok: true as const });
    render(<GradeListaDesejos itens={[ATIVO, DESATIVADO, ESGOTADO]} page={1} size={20} total={23} aoMoverParaCarrinho={aoMover} aoRemover={aoRemover} />);
    expect(screen.getByText('23 de 100')).toBeInTheDocument();
    expect(screen.getByText(/Página 1 de 2 · 23 produtos/)).toBeInTheDocument();
    const cards = screen.getAllByRole('article');
    expect(within(cards[0]!).getByText('Em Estoque')).toBeInTheDocument();
    expect(within(cards[0]!).getByRole('button', { name: 'Mover para o Carrinho' })).toBeEnabled();
    expect(within(cards[1]!).getAllByText('Indisponível').length).toBeGreaterThanOrEqual(2);
    expect(within(cards[1]!).getByRole('button', { name: 'Indisponível' })).toBeDisabled();
    expect(within(cards[1]!).getByRole('button', { name: 'Remover' })).toBeEnabled();
    expect(within(cards[2]!).getAllByText('Esgotado')).toHaveLength(2);
    expect(within(cards[2]!).getByRole('button', { name: 'Indisponível' })).toBeDisabled();
    await u.click(within(cards[0]!).getByRole('button', { name: 'Mover para o Carrinho' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao adicionar.');
    await u.click(within(cards[0]!).getByRole('button', { name: 'Mover para o Carrinho' }));
    expect(await screen.findByText(/movido para o Carrinho/)).toHaveAttribute('role', 'status');
    await u.click(within(cards[1]!).getByRole('button', { name: 'Remover' }));
    expect(aoRemover).toHaveBeenCalledWith(P_2);
    expect(screen.getByText('21 de 100')).toBeInTheDocument();
  });
  it('GradeListaDesejos exibe estado vazio com CTA para a vitrine', () => {
    render(<GradeListaDesejos itens={[]} page={1} size={20} total={0} />);
    expect(screen.getByText('0 de 100')).toBeInTheDocument();
    expect(screen.getByText('Sua Lista de Desejos está vazia')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explorar vitrine' })).toHaveAttribute('href', '/');
  });
});

const conta = (papel: 'CLIENTE' | 'ADMINISTRADOR') => ({ id: ID_1, papel, nome: 'Ana', email: 'ana@test.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' });
describe('Botão de Lista de Desejos, helper e action (M3-14)', () => {
  it('idsNaListaDesejos devolve vazio sem API para visitante/outro papel, junta 2 páginas e absorve erro', async () => {
    expect((await idsNaListaDesejos()).size).toBe(0);
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR')));
    expect((await idsNaListaDesejos()).size).toBe(0);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    mocks.fetch.mockReset().mockResolvedValueOnce(jsonRes(conta('CLIENTE'))).mockResolvedValueOnce(jsonRes({ itens: [ATIVO], page: 1, size: 50, total: 51 })).mockResolvedValueOnce(jsonRes({ itens: [ESGOTADO], page: 2, size: 50, total: 51 }));
    expect([...(await idsNaListaDesejos())]).toEqual([P_1, P_3]);
    expect(mocks.fetch.mock.calls[1]![0]).toBe('http://api.test/v1/lista-desejos?page=1&size=50');
    expect(mocks.fetch.mock.calls[1]![1].cache).toBe('no-store');
    expect(mocks.fetch.mock.calls[2]![0]).toBe('http://api.test/v1/lista-desejos?page=2&size=50');
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('CLIENTE'))).mockResolvedValueOnce(jsonRes({ codigo: 'ERRO_INTERNO', title: '500', detail: 'Falha' }, 500));
    expect((await idsNaListaDesejos()).size).toBe(0);
  });
  it('alternarListaDesejos trata visitante, adicionar, duplicata, teto 100 e remover', async () => {
    expect(await alternarListaDesejos(P_1, true, '/produtos/nb')).toMatchObject({ ok: false, exigeLogin: true, retorno: '/produtos/nb' });
    expect(await alternarListaDesejos(P_1, true, '//evil.test')).toMatchObject({ ok: false, exigeLogin: true, retorno: '/' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes(ATIVO, 201)).mockResolvedValueOnce(jsonRes({ codigo: 'ITEM_JA_NA_LISTA_DESEJOS', title: '409', detail: 'Já existe' }, 409)).mockResolvedValueOnce(jsonRes({ codigo: 'LIMITE_LISTA_DESEJOS_ATINGIDO', title: '409', detail: 'Limite' }, 409)).mockResolvedValueOnce(jsonRes(null, 204));
    expect(await alternarListaDesejos(P_1, true)).toEqual({ ok: true, naListaDesejos: true });
    expect(mocks.fetch.mock.calls[0]![0]).toBe('http://api.test/v1/lista-desejos/itens');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/lista-desejos');
    expect(await alternarListaDesejos(P_1, true)).toEqual({ ok: true, naListaDesejos: true });
    expect(await alternarListaDesejos(P_2, true)).toEqual({ ok: false, erro: 'Sua lista atingiu o limite de 100 produtos. Remova um item para salvar outro.' });
    expect(await alternarListaDesejos(P_1, false)).toEqual({ ok: true, naListaDesejos: false });
    expect(mocks.fetch.mock.calls[3]![1].method).toBe('DELETE');
  });
  it('BotaoDesejosCard alterna aria-pressed otimisticamente, reverte em erro com aria-live e redireciona visitante', async () => {
    const u = userEvent.setup();
    let resolverErro!: (v: { ok: false; erro: string }) => void;
    const acao = vi.fn().mockImplementationOnce(() => new Promise((r) => { resolverErro = r; })).mockResolvedValueOnce({ ok: true as const, naListaDesejos: true }).mockResolvedValueOnce({ ok: false as const, erro: 'Entre.', exigeLogin: true, retorno: '/produtos/nb' });
    render(<BotaoDesejosCard produtoId={P_1} produtoNome="Notebook ProBook" naListaDesejos={false} variante="rotulo" acaoAlternarDesejos={acao} />);
    const btn = screen.getByRole('button', { name: 'Adicionar à Lista de Desejos' });
    await u.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    resolverErro({ ok: false, erro: 'Sua lista atingiu o limite de 100 produtos.' });
    const alerta = await screen.findByRole('alert');
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(alerta).toHaveTextContent('limite de 100 produtos');
    expect(alerta.parentElement).toHaveAttribute('aria-live', 'polite');
    await u.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveTextContent('Na Lista de Desejos');
    await u.click(btn);
    expect(mocks.push).toHaveBeenCalledWith('/login?retorno=%2Fprodutos%2Fnb');
  });
});
