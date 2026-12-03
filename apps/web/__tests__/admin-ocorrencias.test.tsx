import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), refresh: vi.fn(), replace: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }) }));
import { resolverOcorrenciaAdmin } from '@/app/(admin)/admin/ocorrencias/[id]/actions';
import AdminOcorrenciaDetalhePage from '@/app/(admin)/admin/ocorrencias/[id]/page';
import AdminOcorrenciasPage from '@/app/(admin)/admin/ocorrencias/page';
import { FormResolverOcorrencia } from '@/components/admin/FormResolverOcorrencia';
import { detalharOcorrenciaAdmin, listarOcorrenciasAdmin } from '@/lib/admin-ocorrencias';

const [OCC_1, PED_1, OP_1, ADM_1] = ['123e4567-e89b-42d3-a456-426614174011', '223e4567-e89b-42d3-a456-426614174012', '323e4567-e89b-42d3-a456-426614174013', '423e4567-e89b-42d3-a456-426614174014'];
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: ADM_1, papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const occAberta = { id: OCC_1, pedidoId: PED_1, numeroPedido: 402, tipo: 'ESTOQUE_DIVERGENTE' as const, descricao: 'Falta 1 unidade na prateleira B-04.', status: 'ABERTA' as const, abertaPorId: OP_1, abertaPorNome: 'Rafael Souza', resolucao: null, observacaoResolucao: null, resolvidaPorId: null, resolvidaPorNome: null, resolvidaEm: null, criadoEm: '2026-12-01T10:00:00Z' };
const occResolvida = (resolucao: 'SEPARACAO_LIBERADA' | 'PEDIDO_CANCELADO', obs: string) => ({ ...occAberta, status: 'RESOLVIDA' as const, resolucao, observacaoResolucao: obs, resolvidaPorId: ADM_1, resolvidaPorNome: 'Camila', resolvidaEm: '2026-12-01T11:30:00Z' });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Ocorrências Admin /admin/ocorrencias e /[id] (M4-21)', () => {
  it('BFF valida UUID com notFound, usa cache no-store e filtros de status/paginação', async () => {
    await expect(detalharOcorrenciaAdmin('id-invalido')).rejects.toThrow('NOT_FOUND');
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [occAberta], page: 2, size: 20, total: 25 })).mockResolvedValueOnce(resJson(occAberta));
    const lista = await listarOcorrenciasAdmin({ status: 'ABERTA', page: 2, size: 20 });
    expect(lista.itens).toHaveLength(1); expect(mocks.fetch.mock.calls[0]![0]).toBe('http://api.test/v1/admin/ocorrencias?status=ABERTA&page=2&size=20'); expect(mocks.fetch.mock.calls[0]![1]).toMatchObject({ cache: 'no-store' });
    expect((await detalharOcorrenciaAdmin(OCC_1)).numeroPedido).toBe(402);
  });
  it('resolverOcorrenciaAdmin valida campos, libera, cancela e trata 409 OCORRENCIA_JA_RESOLVIDA concorrente', async () => {
    const invalida = await resolverOcorrenciaAdmin(OCC_1, { resolucao: 'PEDIDO_CANCELADO', observacao: 'curt' });
    expect(!invalida.ok && invalida.errors?.observacao?.[0]).toMatch(/motivo do cancelamento/i); expect(mocks.fetch).not.toHaveBeenCalled();
    const liberada = occResolvida('SEPARACAO_LIBERADA', 'Estoque conferido, separar normalmente.'), cancelada = occResolvida('PEDIDO_CANCELADO', 'Produto avariado sem reposição.');
    mocks.fetch.mockResolvedValueOnce(resJson(liberada)).mockResolvedValueOnce(resJson(cancelada)).mockResolvedValueOnce(resJson({ codigo: 'OCORRENCIA_JA_RESOLVIDA', title: 'Conflito', detail: 'Já resolvida', resolucao: 'SEPARACAO_LIBERADA', resolvidaEm: '2026-12-01T11:30:00Z' }, 409));
    expect(await resolverOcorrenciaAdmin(OCC_1, { resolucao: 'SEPARACAO_LIBERADA', observacao: 'Estoque conferido, separar normalmente.' })).toEqual({ ok: true, ocorrencia: liberada });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/ocorrencias'); expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/ocorrencias/${OCC_1}`);
    expect(await resolverOcorrenciaAdmin(OCC_1, { resolucao: 'PEDIDO_CANCELADO', observacao: 'Produto avariado sem reposição.' })).toEqual({ ok: true, ocorrencia: cancelada });
    const conflito = await resolverOcorrenciaAdmin(OCC_1, { resolucao: 'PEDIDO_CANCELADO', observacao: 'Motivo concorrente.' });
    expect(!conflito.ok && conflito.conflitoConcorrente && conflito.recarregar).toBe(true); expect(!conflito.ok && conflito.detalheConcorrencia).toEqual({ resolucao: 'SEPARACAO_LIBERADA', resolvidaEm: '2026-12-01T11:30:00Z' }); expect(!conflito.ok && conflito.erro).toMatch(/outro administrador.*Separação liberada/i);
  });
  it('AdminOcorrenciasPage e AdminOcorrenciaDetalhePage exigem admin, exibem filtros, links 3b e estado aberto/resolvido', async () => {
    mocks.jar.clear(); await expect(AdminOcorrenciasPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Focorrencias');
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : u.includes(`/admin/ocorrencias/${OCC_1}`) ? occAberta : { itens: [occAberta], page: 1, size: 20, total: 25 }));
    render(await AdminOcorrenciasPage({ searchParams: Promise.resolve({ status: 'ABERTA' }) }));
    expect(screen.getByRole('link', { name: 'Abertas' })).toHaveAttribute('aria-current', 'page'); expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', '/admin/ocorrencias?status=ABERTA&page=2');
    cleanup(); render(await AdminOcorrenciaDetalhePage({ params: Promise.resolve({ id: OCC_1 }), searchParams: Promise.resolve({ conflito: 'ja-resolvida' }) }));
    expect(screen.getByRole('link', { name: 'Ver Pedido #402' })).toHaveAttribute('href', `/admin/pedidos/${PED_1}`); expect(screen.getByRole('link', { name: 'Ajustar estoque (Produtos)' })).toHaveAttribute('href', '/admin/produtos'); expect(screen.getByRole('heading', { name: 'Resolver ocorrência' })).toBeInTheDocument(); expect(screen.queryByRole('alert')).toBeNull();
    cleanup(); mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : occResolvida('SEPARACAO_LIBERADA', 'Estoque conferido.')));
    render(await AdminOcorrenciaDetalhePage({ params: Promise.resolve({ id: OCC_1 }) }));
    expect(screen.queryByRole('heading', { name: 'Resolver ocorrência' })).toBeNull(); expect(screen.queryByRole('alert')).toBeNull(); expect(screen.getByText(/Ocorrência resolvida: Separação liberada/i)).toBeInTheDocument();
    cleanup(); render(await AdminOcorrenciaDetalhePage({ params: Promise.resolve({ id: OCC_1 }), searchParams: Promise.resolve({ conflito: 'ja-resolvida' }) }));
    expect(screen.queryByRole('heading', { name: 'Resolver ocorrência' })).toBeNull(); expect(screen.getByRole('alert')).toHaveTextContent(/Esta ocorrência já foi resolvida por outro administrador\..*Decisão registrada: Separação liberada/i);
  });
  it('FormResolverOcorrencia exige campos por decisão e navega com ?conflito=ja-resolvida em 409 concorrente', async () => {
    const u = userEvent.setup(), aoEnviar = vi.fn().mockResolvedValueOnce({ ok: false, erro: 'Esta ocorrência já foi resolvida por outro administrador.', conflitoConcorrente: true, detalheConcorrencia: { resolucao: 'SEPARACAO_LIBERADA', resolvidaEm: '2026-12-01T11:30:00Z' }, recarregar: true }).mockResolvedValueOnce({ ok: true, ocorrencia: occResolvida('PEDIDO_CANCELADO', 'Sem unidade disponível.') });
    render(<FormResolverOcorrencia ocorrenciaId={OCC_1} numeroPedido={402} aoEnviar={aoEnviar} />);
    await u.click(screen.getByRole('radio', { name: /Liberar separação/i })); await u.click(screen.getByRole('button', { name: /Confirmar liberação/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/observação da liberação/i)); expect(aoEnviar).not.toHaveBeenCalled();
    await u.click(screen.getByRole('radio', { name: /Cancelar pedido/i })); await u.click(screen.getByRole('button', { name: /Confirmar cancelamento/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/motivo do cancelamento/i));
    await u.type(screen.getByLabelText('Motivo obrigatório do cancelamento'), 'Sem unidade disponível.');
    await u.click(screen.getByRole('button', { name: /Confirmar cancelamento/i }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/outro administrador.*Separação liberada/i)); expect(mocks.replace).toHaveBeenCalledWith(`/admin/ocorrencias/${OCC_1}?conflito=ja-resolvida`); expect(mocks.refresh).not.toHaveBeenCalled();
    await u.click(screen.getByRole('button', { name: /Confirmar cancelamento/i }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Pedido #402 cancelado/i)); expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});
