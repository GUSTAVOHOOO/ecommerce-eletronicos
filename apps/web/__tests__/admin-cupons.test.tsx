import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), refresh: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath })); vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh }) }));
import { atualizarCupomAdmin, criarCupomAdmin } from '@/app/(admin)/admin/cupons/actions'; import AdminCupomDetalhePage from '@/app/(admin)/admin/cupons/[id]/page'; import AdminCuponsPage from '@/app/(admin)/admin/cupons/page'; import { FormCupom } from '@/components/admin/FormCupom'; import { detalharCupomAdmin, listarCuponsAdmin, listarUsosCupomAdmin } from '@/lib/admin-cupons';

const [CUP_1, PED_1, PED_2, USR_1] = ['123e4567-e89b-42d3-a456-426614174011', '223e4567-e89b-42d3-a456-426614174012', '323e4567-e89b-42d3-a456-426614174013', '423e4567-e89b-42d3-a456-426614174014'];
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: USR_1, papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const cupom = (jaUtilizado: boolean, usos = jaUtilizado ? 2 : 0) => ({ id: CUP_1, codigo: 'VOLT10', tipo: 'PERCENTUAL' as const, valorCentavos: null, percentual: 10, tetoDescontoCentavos: 25000, validoDe: '2026-11-01T12:00:00.000Z', validoAte: '2026-12-31T23:59:00.000Z', limiteUsos: 100, usos, valorMinimoPedidoCentavos: 50000, umUsoPorCliente: true, acumulaComPromocao: false, ativo: true, jaUtilizado, criadoEm: '2026-11-01T10:00:00.000Z' });
const usosPag = (page = 1, total = 25) => ({ totalUsosAtivos: 12, totalDevolvidos: 3, itens: [{ id: PED_1, pedidoId: PED_1, numeroPedido: 100010, clienteId: USR_1, clienteNome: 'Ana Oliveira', descontoCentavos: 5000, criadoEm: '2026-11-10T14:00:00.000Z', devolvidoEm: null }, { id: PED_2, pedidoId: PED_2, numeroPedido: 100011, clienteId: USR_1, clienteNome: 'Bruno Lima', descontoCentavos: 3000, criadoEm: '2026-11-11T15:00:00.000Z', devolvidoEm: '2026-11-12T09:00:00.000Z' }], page, size: 20, total });
beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Cupons Admin /admin/cupons e /admin/cupons/[id] (M4-14)', () => {
  it('BFF valida UUID com notFound, usa cache no-store e envia query de busca/paginacao', async () => {
    await expect(detalharCupomAdmin('invalido')).rejects.toThrow('NOT_FOUND'); await expect(listarUsosCupomAdmin('invalido')).rejects.toThrow('NOT_FOUND');
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: [cupom(false)], page: 1, size: 20, total: 1 })).mockResolvedValueOnce(resJson(usosPag(2, 25)));
    const lista = await listarCuponsAdmin({ busca: 'VOLT', ativo: true, page: 1, size: 20 }), usos = await listarUsosCupomAdmin(CUP_1, { page: 2, size: 20 });
    expect([lista.itens[0]?.codigo, usos.totalDevolvidos, mocks.fetch.mock.calls[0]![0], mocks.fetch.mock.calls[1]![0]]).toEqual(['VOLT10', 3, 'http://api.test/v1/admin/cupons?busca=VOLT&ativo=true&page=1&size=20', `http://api.test/v1/admin/cupons/${CUP_1}/usos?page=2&size=20`]);
    expect(mocks.fetch.mock.calls[0]![1]).toMatchObject({ cache: 'no-store' });
  });
  it('actions validam entrada, criam cupom, tratam 409 CUPOM_JA_UTILIZADO e revalidam rotas', async () => {
    const inv = await criarCupomAdmin({ codigo: 'A', tipo: 'PERCENTUAL', percentual: 150, validoDe: '2026-12-02T10:00:00Z', validoAte: '2026-12-01T10:00:00Z', umUsoPorCliente: false, acumulaComPromocao: false });
    expect([!inv.ok && inv.errors?.codigo?.[0], !inv.ok && inv.errors?.validoAte?.[0]]).toEqual([expect.stringMatching(/2 a 50/i), expect.stringMatching(/posterior/i)]); expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson(cupom(false), 201)).mockResolvedValueOnce(resJson({ codigo: 'CUPOM_JA_UTILIZADO', title: '409', detail: 'Travado' }, 409)).mockResolvedValueOnce(resJson({ ...cupom(true), ativo: false }));
    expect(await criarCupomAdmin({ codigo: 'volt10', tipo: 'PERCENTUAL', percentual: 10, tetoDescontoCentavos: 25000, validoDe: '2026-11-01T12:00:00Z', validoAte: '2026-12-31T23:59:00Z', limiteUsos: 100, valorMinimoPedidoCentavos: 50000, umUsoPorCliente: true, acumulaComPromocao: false })).toEqual({ ok: true, cupom: cupom(false) });
    const travado = await atualizarCupomAdmin(CUP_1, { percentual: 25 }), atual = await atualizarCupomAdmin(CUP_1, { ativo: false, limiteUsos: 120 });
    expect([!travado.ok && travado.erro, atual.ok && atual.cupom.ativo]).toEqual([expect.stringMatching(/RN-PRC-15/i), false]); expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/cupons'); expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/cupons/${CUP_1}`);
  });
  it('AdminCuponsPage exige admin, lista cupons e FormCupom cria novo cupom', async () => {
    mocks.jar.clear(); await expect(AdminCuponsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Fcupons');
    mocks.jar.set('__Host-acesso', 'jwt-adm'); mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : { itens: [cupom(false)], page: 1, size: 20, total: 1 }));
    render(await AdminCuponsPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { name: 'Cupons de desconto' })).toBeInTheDocument(); expect(within(screen.getByRole('table')).getByRole('link', { name: 'VOLT10' })).toHaveAttribute('href', `/admin/cupons/${CUP_1}`); cleanup();
    const u = userEvent.setup(), aoCriar = vi.fn().mockResolvedValue({ ok: true, cupom: { ...cupom(false), codigo: 'FIXO50', tipo: 'VALOR_FIXO', valorCentavos: 5000, percentual: null, tetoDescontoCentavos: null } });
    render(<FormCupom aoCriar={aoCriar} />);
    await u.type(screen.getByLabelText('Código'), 'fixo50'); await u.selectOptions(screen.getByLabelText('Tipo'), 'VALOR_FIXO'); await u.type(screen.getByLabelText('Valor fixo (centavos)'), '5000'); await u.type(screen.getByLabelText('Válido de'), '2026-12-01T10:00'); await u.type(screen.getByLabelText('Válido até'), '2026-12-20T18:00'); await u.click(screen.getByRole('button', { name: 'Criar cupom' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/FIXO50 criado com sucesso/i)); expect(aoCriar).toHaveBeenCalledWith(expect.objectContaining({ codigo: 'FIXO50', tipo: 'VALOR_FIXO', valorCentavos: 5000, percentual: null })); expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
  it('AdminCupomDetalhePage e FormCupom aplicam trava RN-PRC-15 e exibem tabela paginada de usos/devolucoes', async () => {
    mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : u.includes('/usos') ? usosPag(1, 25) : cupom(true, 12)));
    render(await AdminCupomDetalhePage({ params: Promise.resolve({ id: CUP_1 }), searchParams: Promise.resolve({ page: '1' }) }));
    expect(screen.getByRole('note')).toHaveTextContent(/Trava pós-uso \(RN-PRC-15\)/i); expect(screen.getByLabelText('Código')).toBeDisabled(); expect(screen.getByLabelText('Tipo')).toBeDisabled(); expect(screen.getByLabelText('Percentual (%)')).toBeDisabled(); expect(screen.getByLabelText('Limite de usos (opcional)')).toBeEnabled();
    const tabela = screen.getByRole('table'); expect(within(tabela).getByText('#100010')).toBeInTheDocument(); expect(within(tabela).getByText('Aplicado')).toBeInTheDocument(); expect(within(tabela).getByText('#100011')).toBeInTheDocument(); expect(within(tabela).getByText(/Devolvido em/i)).toBeInTheDocument();
    expect(screen.getByText(/Página 1 de 2 · 25 usos/)).toBeInTheDocument(); expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', `/admin/cupons/${CUP_1}?page=2`); cleanup();
    const u = userEvent.setup(), aoAtualizar = vi.fn().mockResolvedValue({ ok: true, cupom: { ...cupom(true, 12), limiteUsos: 200, ativo: false } });
    render(<FormCupom cupomInicial={cupom(true, 12)} totalUsos={25} aoAtualizar={aoAtualizar} />);
    await u.clear(screen.getByLabelText('Limite de usos (opcional)')); await u.type(screen.getByLabelText('Limite de usos (opcional)'), '200'); await u.click(screen.getByLabelText('Cupom ativo')); await u.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/atualizado com sucesso/i)); expect(aoAtualizar).toHaveBeenCalledWith(CUP_1, expect.objectContaining({ limiteUsos: 200, ativo: false })); expect(Object.keys(aoAtualizar.mock.calls[0]![1]).sort()).toEqual(['ativo', 'limiteUsos', 'validoAte', 'validoDe']);
  });
});
