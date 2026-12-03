import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
import AdminProdutoPromocoesPage from '@/app/(admin)/admin/produtos/[id]/promocoes/page';
import { criarPromocaoAdmin, encerrarPromocaoAdmin, excluirPromocaoFuturaAdmin } from '@/app/(admin)/admin/produtos/[id]/promocoes/actions';
import { GestorPromocoes } from '@/components/admin/GestorPromocoes';
import { listarPromocoesProdutoAdmin, type PromocaoSaida } from '@/lib/admin-promocoes';

const [P1, PR_VIG, PR_FUT, PR_ENC, U1] = ['123e4567-e89b-42d3-a456-426614174010', '123e4567-e89b-42d3-a456-426614174011', '123e4567-e89b-42d3-a456-426614174012', '123e4567-e89b-42d3-a456-426614174013', '123e4567-e89b-42d3-a456-426614174099'];
const AGORA = Date.parse('2026-12-01T12:00:00.000Z'), ROTA = `/admin/produtos/${P1}/promocoes`;
const promo = (id: string, preco: number, inicioEm: string, fimEm: string, vigente: boolean): PromocaoSaida => ({ id, produtoId: P1, precoPromocionalCentavos: preco, inicioEm, fimEm, vigente, criadaEm: '2026-11-01T00:00:00.000Z' });
const LISTA: PromocaoSaida[] = [promo(PR_VIG, 8000, '2026-11-30T00:00:00Z', '2026-12-05T00:00:00Z', true), promo(PR_FUT, 7500, '2026-12-10T00:00:00Z', '2026-12-15T00:00:00Z', false), promo(PR_ENC, 8500, '2026-11-01T00:00:00Z', '2026-11-10T00:00:00Z', false)];
const resJson = (b: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(b), { status, headers: status === 204 ? undefined : { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Painel /admin/produtos/[id]/promocoes (M4-13)', () => {
  it('BFF valida UUID e Page exige ADMINISTRADOR antes de renderizar GestorPromocoes', async () => {
    await expect(listarPromocoesProdutoAdmin('invalido')).rejects.toThrow('NOT_FOUND');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: U1, papel: 'CLIENTE', nome: 'Ana', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' }));
    await expect(AdminProdutoPromocoesPage({ params: Promise.resolve({ id: P1 }), searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: U1, papel: 'ADMINISTRADOR', nome: 'Adm', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' }))
      .mockResolvedValueOnce(resJson({ id: P1, nome: 'Teclado', slug: 'teclado', marca: 'Volt', descricao: 'RGB', categoriaId: U1, categoriaNome: 'Periféricos', subcategoriaId: U1, subcategoriaNome: 'Teclados', precoCentavos: 10000, promocaoVigente: null, pesoGramas: 900, estoque: 10, estoqueMinimo: 5, abaixoEstoqueMinimo: false, garantiaContratualMeses: 12, ativo: true, notaMedia: null, totalAvaliacoes: 0, imagens: [], especificacoes: [], criadoEm: '2026-01-01T00:00:00Z', atualizadoEm: '2026-01-01T00:00:00Z' }))
      .mockResolvedValueOnce(resJson({ itens: LISTA, page: 1, size: 20, total: 3 }));
    render(await AdminProdutoPromocoesPage({ params: Promise.resolve({ id: P1 }), searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { name: /Promoções — Teclado/i })).toBeInTheDocument(); expect(mocks.fetch.mock.calls[3]![1]).toMatchObject({ cache: 'no-store' });
  });
  it('Server Actions validam entrada, revalidam catalogo e tratam conflito 409 e encerramento/exclusão', async () => {
    expect((await criarPromocaoAdmin(P1, { precoPromocionalCentavos: 7000, inicioEm: '2026-12-10T00:00:00Z', fimEm: '2026-12-09T00:00:00Z' })).ok).toBe(false); expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson(LISTA[1], 201)).mockResolvedValueOnce(resJson({ codigo: 'PROMOCAO_SOBREPOSTA', title: '409', detail: 'Sobreposta', promocaoConflitante: { id: PR_VIG, inicioEm: LISTA[0]!.inicioEm, fimEm: LISTA[0]!.fimEm, precoPromocionalCentavos: 8000 } }, 409)).mockResolvedValueOnce(resJson({ codigo: 'PRECO_PROMOCIONAL_INVALIDO', title: '422', detail: 'Inválido', erros: [{ campo: 'precoPromocionalCentavos', mensagem: 'Menor que o preço atual.' }] }, 422)).mockResolvedValueOnce(resJson({ ...LISTA[0], vigente: false, fimEm: '2026-12-01T12:00:00Z' })).mockResolvedValueOnce(resJson(null, 204));
    expect(await criarPromocaoAdmin(P1, { precoPromocionalCentavos: 7500, inicioEm: '2026-12-10T00:00:00Z', fimEm: '2026-12-15T00:00:00Z' })).toEqual({ ok: true, promocao: LISTA[1] });
    expect(mocks.updateTag).toHaveBeenCalledWith('catalogo'); expect(mocks.revalidatePath).toHaveBeenCalledWith(ROTA);
    expect(await criarPromocaoAdmin(P1, { precoPromocionalCentavos: 7900, inicioEm: '2026-12-01T00:00:00Z', fimEm: '2026-12-04T00:00:00Z' })).toMatchObject({ ok: false, codigo: 'PROMOCAO_SOBREPOSTA', promocaoConflitante: { id: PR_VIG, precoPromocionalCentavos: 8000 } });
    expect(await criarPromocaoAdmin(P1, { precoPromocionalCentavos: 12000, inicioEm: '2026-12-20T00:00:00Z', fimEm: '2026-12-22T00:00:00Z' })).toMatchObject({ ok: false, errors: { precoPromocionalCentavos: ['Menor que o preço atual.'] } });
    expect((await encerrarPromocaoAdmin(P1, PR_VIG)).ok).toBe(true); expect(await excluirPromocaoFuturaAdmin(P1, PR_FUT)).toEqual({ ok: true }); expect(mocks.updateTag).toHaveBeenCalledTimes(3);
  });
  it('GestorPromocoes exibe ações por estado, valida preço < normal e mostra conflito 409', async () => {
    const u = userEvent.setup(); render(<GestorPromocoes produtoId={P1} precoNormalCentavos={10000} promocoesIniciais={LISTA} agoraMs={AGORA} />);
    const linhas = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(within(linhas[0]!).getByText('Futura')).toBeInTheDocument(); expect(within(linhas[0]!).getByRole('button', { name: 'Excluir futura' })).toBeInTheDocument(); expect(within(linhas[0]!).queryByRole('button', { name: 'Encerrar agora' })).toBeNull();
    expect(within(linhas[1]!).getByText('Vigente')).toBeInTheDocument(); expect(within(linhas[1]!).getByRole('button', { name: 'Encerrar agora' })).toBeInTheDocument(); expect(within(linhas[1]!).queryByRole('button', { name: 'Excluir futura' })).toBeNull();
    expect(within(linhas[2]!).getByText('Encerrada')).toBeInTheDocument(); expect(within(linhas[2]!).queryByRole('button')).toBeNull();
    await u.type(screen.getByLabelText('Preço promocional (centavos)'), '10000'); await u.type(screen.getByLabelText('Início (America/Sao_Paulo)'), '2026-12-20T00:00'); await u.type(screen.getByLabelText('Fim (America/Sao_Paulo)'), '2026-12-25T00:00');
    await u.click(screen.getByRole('button', { name: 'Criar promoção' })); expect(screen.getByRole('alert')).toHaveTextContent(/menor que o preço normal/i); expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson({ codigo: 'PROMOCAO_SOBREPOSTA', title: '409', detail: 'Sobreposta', promocaoConflitante: { id: PR_VIG, inicioEm: LISTA[0]!.inicioEm, fimEm: LISTA[0]!.fimEm, precoPromocionalCentavos: 8000 } }, 409));
    await u.clear(screen.getByLabelText('Preço promocional (centavos)')); await u.type(screen.getByLabelText('Preço promocional (centavos)'), '7000'); await u.click(screen.getByRole('button', { name: 'Criar promoção' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Conflito de vigência \(409\).*80,00/i));
    mocks.fetch.mockResolvedValueOnce(resJson({ ...LISTA[0], vigente: false, fimEm: '2026-12-01T12:00:00Z' })).mockResolvedValueOnce(resJson(null, 204));
    await u.click(screen.getByRole('button', { name: 'Encerrar agora' })); await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/encerrada/i));
    await u.click(screen.getByRole('button', { name: 'Excluir futura' })); await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/excluída/i));
  });
});
