import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), refresh: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag })); vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh }) }));
import { exibirAvaliacaoAdmin, ocultarAvaliacaoAdmin } from '@/app/(admin)/admin/avaliacoes/actions'; import AdminAvaliacoesPage from '@/app/(admin)/admin/avaliacoes/page'; import { ListaModeracaoAvaliacoes } from '@/components/admin/ListaModeracaoAvaliacoes'; import { listarAvaliacoesAdmin, type AvaliacaoAdminSaida } from '@/lib/admin-avaliacoes';

const [AV_1, AV_2, P_1, P_2, CLI_1, ADM_1] = ['123e4567-e89b-42d3-a456-426614174011', '223e4567-e89b-42d3-a456-426614174012', '323e4567-e89b-42d3-a456-426614174013', '423e4567-e89b-42d3-a456-426614174014', '523e4567-e89b-42d3-a456-426614174015', '623e4567-e89b-42d3-a456-426614174016'];
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: ADM_1, papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const avVisivel: AvaliacaoAdminSaida = { id: AV_1, produtoId: P_1, produtoNome: 'Notebook VoltBook Pro', clienteId: CLI_1, autorNome: 'Patrícia Ribeiro', nota: 5, comentario: 'Excelente acabamento.', oculta: false, motivoOcultacao: null, ocultadaPorNome: null, ocultadaEm: null, criadoEm: '2026-11-26T13:15:00.000Z', atualizadoEm: '2026-11-26T13:15:00.000Z' };
const avOculta: AvaliacaoAdminSaida = { id: AV_2, produtoId: P_2, produtoNome: 'Fone Studio Pro', clienteId: CLI_1, autorNome: 'André Nolasco', nota: 2, comentario: 'Comentário ofensivo.', oculta: true, motivoOcultacao: 'Linguagem abusiva', ocultadaPorNome: 'Camila', ocultadaEm: '2026-11-27T10:00:00.000Z', criadoEm: '2026-11-22T19:10:00.000Z', atualizadoEm: '2026-11-27T10:00:00.000Z' };
beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Moderação de Avaliações Admin /admin/avaliacoes (M4-22)', () => {
  it('BFF usa cache no-store, envia filtros na query e valida payload paginado', async () => {
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [avOculta], page: 2, size: 10, total: 15 }));
    const res = await listarAvaliacoesAdmin({ visibilidade: 'ocultas', nota: 2, page: 2, size: 10 });
    expect([res.itens[0]?.oculta, res.total, mocks.fetch.mock.calls[0]![0]]).toEqual([true, 15, 'http://api.test/v1/admin/avaliacoes?oculta=true&nota=2&page=2&size=10']);
    expect(mocks.fetch.mock.calls[0]![1]).toMatchObject({ cache: 'no-store' });
  });
  it('actions exigem motivo obrigatório (RN-AVA-04), revalidam avaliacoes:<produtoId>, catalogo e /admin/avaliacoes', async () => {
    const vazio = await ocultarAvaliacaoAdmin(AV_1, { motivo: '   ' }), curto = await ocultarAvaliacaoAdmin(AV_1, { motivo: 'abc' });
    expect(!vazio.ok && vazio.errors?.motivo?.[0]).toMatch(/motivo obrigatório/i); expect(!curto.ok && curto.errors?.motivo?.[0]).toMatch(/5 caracteres/i); expect(mocks.fetch).not.toHaveBeenCalled();
    const ocultada = { ...avVisivel, oculta: true, motivoOcultacao: 'Spam externo', ocultadaPorNome: 'Camila', atualizadoEm: '2026-11-28T10:00:00.000Z' }, reexibida = { ...avOculta, oculta: false, motivoOcultacao: null, ocultadaPorNome: null, ocultadaEm: null, atualizadoEm: '2026-11-28T11:00:00.000Z' };
    mocks.fetch.mockResolvedValueOnce(resJson(ocultada)).mockResolvedValueOnce(resJson(reexibida)).mockResolvedValueOnce(resJson({ codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Não encontrada' }, 404));
    expect(await ocultarAvaliacaoAdmin(AV_1, { motivo: '  Spam externo  ' })).toEqual({ ok: true, avaliacao: ocultada });
    expect(mocks.updateTag).toHaveBeenCalledWith(`avaliacoes:${P_1}`); expect(mocks.updateTag).toHaveBeenCalledWith('catalogo'); expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/avaliacoes');
    expect(await exibirAvaliacaoAdmin(AV_2)).toEqual({ ok: true, avaliacao: reexibida }); expect(mocks.updateTag).toHaveBeenCalledWith(`avaliacoes:${P_2}`);
    expect(await exibirAvaliacaoAdmin(AV_2)).toEqual({ ok: false, erro: 'Avaliação não encontrada.' });
  });
  it('AdminAvaliacoesPage exige administrador, aplica filtros de URL (incluindo Produto) e renderiza paginação', async () => {
    mocks.jar.clear(); await expect(AdminAvaliacoesPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Favaliacoes');
    const prodMock = (id: string, nome: string, slug: string) => ({ id, nome, slug, marca: 'Volt', descricao: 'Desc', categoriaId: ADM_1, categoriaNome: 'Áudio', subcategoriaId: CLI_1, subcategoriaNome: 'Fones', precoCentavos: 19900, promocaoVigente: null, pesoGramas: 200, estoque: 10, estoqueMinimo: 5, abaixoEstoqueMinimo: false, garantiaContratualMeses: 12, ativo: true, notaMedia: 4.5, totalAvaliacoes: 2, imagens: [], especificacoes: [], criadoEm: '2026-01-01T00:00:00Z', atualizadoEm: '2026-01-01T00:00:00Z' });
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : u.includes('/admin/produtos') ? { itens: [prodMock(P_1, 'Notebook VoltBook Pro', 'notebook-voltbook'), prodMock(P_2, 'Fone Studio Pro', 'fone-studio')], page: 1, size: 50, total: 2 } : { itens: [avOculta], page: 1, size: 20, total: 25 }));
    render(await AdminAvaliacoesPage({ searchParams: Promise.resolve({ visibilidade: 'ocultas', nota: '2', produtoId: P_2, page: '1' }) }));
    expect(screen.getByRole('heading', { name: 'Moderação de Avaliações' })).toBeInTheDocument();
    expect(screen.getByLabelText('Produto')).toHaveValue(P_2);
    expect(within(screen.getByLabelText('Produto')).getByRole('option', { name: 'Todos' })).toBeInTheDocument();
    expect(screen.getByLabelText('Visibilidade')).toHaveValue('ocultas'); expect(screen.getByLabelText('Nota')).toHaveValue('2');
    expect(mocks.fetch.mock.calls.some(([u]) => String(u).includes(`/admin/avaliacoes?oculta=true&nota=2&produtoId=${P_2}&page=1`))).toBe(true);
    expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', `/admin/avaliacoes?visibilidade=ocultas&nota=2&produtoId=${P_2}&page=2`);
  });
  it('ListaModeracaoAvaliacoes exibe visível x oculta com motivo, valida motivo e reexibe', async () => {
    const u = userEvent.setup();
    const aoOcultar = vi.fn(async (id: string, ent: { motivo: string }) => ({ ok: true as const, avaliacao: { ...avVisivel, id, oculta: true, motivoOcultacao: ent.motivo, ocultadaPorNome: 'Camila', atualizadoEm: '2026-11-28T12:00:00.000Z' } }));
    const aoExibir = vi.fn(async (id: string) => ({ ok: true as const, avaliacao: { ...avOculta, id, oculta: false, motivoOcultacao: null, ocultadaPorNome: null, ocultadaEm: null, atualizadoEm: '2026-11-28T12:05:00.000Z' } }));
    render(<ListaModeracaoAvaliacoes avaliacoes={[avVisivel, avOculta]} aoOcultar={aoOcultar} aoExibir={aoExibir} />);
    const cardVis = screen.getByRole('article', { name: /Patrícia Ribeiro/i }), cardOc = screen.getByRole('article', { name: /André Nolasco/i });
    expect(within(cardVis).getByText('Publicada')).toBeInTheDocument(); expect(within(cardOc).getByText('Oculta')).toBeInTheDocument(); expect(within(cardOc).getByText(/Linguagem abusiva/i)).toBeInTheDocument();
    await u.click(within(cardVis).getByRole('button', { name: 'Ocultar' })); await u.click(await screen.findByRole('button', { name: 'Confirmar ocultação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/motivo obrigatório/i); expect(aoOcultar).not.toHaveBeenCalled();
    await u.type(screen.getByLabelText('Motivo obrigatório da ocultação'), 'Link de spam comercial'); await u.click(screen.getByRole('button', { name: 'Confirmar ocultação' }));
    await waitFor(() => expect(aoOcultar).toHaveBeenCalledWith(AV_1, { motivo: 'Link de spam comercial' }));
    expect(within(cardVis).getByText('Oculta')).toBeInTheDocument(); expect(within(cardVis).getByText(/Link de spam comercial/i)).toBeInTheDocument();
    await u.click(within(cardOc).getByRole('button', { name: 'Reexibir' })); await waitFor(() => expect(aoExibir).toHaveBeenCalledWith(AV_2));
    expect(within(cardOc).getByText('Publicada')).toBeInTheDocument(); expect(within(cardOc).queryByText(/Linguagem abusiva/i)).not.toBeInTheDocument(); expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });
});
