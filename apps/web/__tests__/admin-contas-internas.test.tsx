import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: vi.fn(), redirect: mocks.redirect }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
import AdminContasInternasPage from '@/app/(admin)/admin/contas-internas/page';
import { atualizarContaInternaAdmin, criarContaInternaAdmin, redefinirSenhaContaInternaAdmin } from '@/app/(admin)/admin/contas-internas/actions';
import { GestorContasInternas } from '@/components/admin/GestorContasInternas';
import type { ContaInternaSaida } from '@/lib/admin-contas';

const [ADM, OP1, OP2] = ['123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174003'];
const conta = (o: Partial<ContaInternaSaida> = {}): ContaInternaSaida => ({ id: ADM, nome: 'Carla Admin', email: 'carla@volteletronicos.example', papel: 'ADMINISTRADOR', ativo: true, trocaSenhaObrigatoria: false, ultimoAcessoEm: '2026-11-30T12:00:00Z', desativadoEm: null, criadoEm: '2026-01-01T00:00:00Z', ...o });
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); localStorage.clear(); sessionStorage.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Painel /admin/contas-internas (M4-19)', () => {
  it('Server Actions validam entrada, revalidam rota e tratam duplicata, auto-desativação, auto-rebaixamento e último admin', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    const nova = conta({ id: OP1, nome: 'Marcos Op', email: 'marcos@volteletronicos.example', papel: 'OPERADOR_LOGISTICO', trocaSenhaObrigatoria: true, ultimoAcessoEm: null });
    mocks.fetch.mockResolvedValueOnce(resJson({ conta: nova, senhaTemporaria: 'Tmp#000001!Loja26' }, 201)).mockResolvedValueOnce(resJson({ codigo: 'EMAIL_JA_CADASTRADO', title: '409', detail: 'Duplicado' }, 409)).mockResolvedValueOnce(resJson({ codigo: 'AUTO_DESATIVACAO_PROIBIDA', title: '409', detail: 'Propria' }, 409)).mockResolvedValueOnce(resJson({ codigo: 'AUTO_DESATIVACAO_PROIBIDA', title: '409', detail: 'Rebaixar' }, 409)).mockResolvedValueOnce(resJson({ codigo: 'ULTIMO_ADMINISTRADOR_ATIVO', title: '409', detail: 'Ultimo' }, 409)).mockResolvedValueOnce(resJson({ conta: { ...nova, ativo: true, trocaSenhaObrigatoria: true }, senhaTemporaria: 'Tmp#000002!Loja26' })).mockResolvedValueOnce(resJson({ usuarioId: OP1, senhaTemporaria: 'Tmp#000003!Loja26' }));
    expect(await criarContaInternaAdmin({ nome: 'Marcos Op', email: 'MARCOS@volteletronicos.example', papel: 'OPERADOR_LOGISTICO' })).toEqual({ ok: true, conta: nova, senhaTemporaria: 'Tmp#000001!Loja26' });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/contas-internas');
    const dup = await criarContaInternaAdmin({ nome: 'Outro', email: 'marcos@volteletronicos.example', papel: 'OPERADOR_LOGISTICO' }), autoDes = await atualizarContaInternaAdmin(ADM, { ativo: false }), autoReb = await atualizarContaInternaAdmin(ADM, { papel: 'OPERADOR_LOGISTICO' }), ultimo = await atualizarContaInternaAdmin(ADM, { ativo: false });
    expect(!dup.ok && dup.errors?.email?.[0]).toMatch(/já está em uso/i); expect(!autoDes.ok && autoDes.erro).toMatch(/desativar a própria conta/i);
    expect(!autoReb.ok && autoReb.erro).toMatch(/rebaixar o papel da própria conta/i); expect(!ultimo.ok && ultimo.erro).toMatch(/último administrador ativo/i);
    expect(await atualizarContaInternaAdmin(OP1, { ativo: true })).toMatchObject({ ok: true, senhaTemporaria: 'Tmp#000002!Loja26' });
    expect(await redefinirSenhaContaInternaAdmin(OP1)).toEqual({ ok: true, senhaTemporaria: 'Tmp#000003!Loja26' });
    expect((await atualizarContaInternaAdmin('nao-uuid', { ativo: false })).ok).toBe(false);
  });
  it('AdminContasInternasPage exige ADMINISTRADOR e renderiza contas paginadas', async () => {
    await expect(AdminContasInternasPage()).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Fcontas-internas');
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: OP1, papel: 'OPERADOR_LOGISTICO', nome: 'Op', email: 'op@volteletronicos.example', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' }));
    await expect(AdminContasInternasPage()).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockResolvedValueOnce(resJson({ id: ADM, papel: 'ADMINISTRADOR', nome: 'Carla Admin', email: 'carla@volteletronicos.example', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' })).mockResolvedValueOnce(resJson({ itens: [conta()], page: 1, size: 20, total: 1 }));
    render(await AdminContasInternasPage({ searchParams: Promise.resolve({ page: '1' }) }));
    expect(screen.getByRole('heading', { name: 'Contas internas' })).toBeInTheDocument(); expect(screen.getByText('Sua conta')).toBeInTheDocument();
  });
  it('GestorContasInternas exibe senhaTemporaria uma única vez, copia com aria-live="polite" e mostra erros RN-CON-07', async () => {
    const u = userEvent.setup(), writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } }); mocks.jar.set('__Host-acesso', 'jwt-adm');
    const desativada = conta({ id: OP2, nome: 'Bruno Inativo', email: 'bruno@volteletronicos.example', papel: 'OPERADOR_LOGISTICO', ativo: false, ultimoAcessoEm: null, desativadoEm: '2026-11-01T00:00:00Z' }), criada = conta({ id: OP1, nome: 'Ana Operacao', email: 'ana@volteletronicos.example', papel: 'OPERADOR_LOGISTICO', trocaSenhaObrigatoria: true, ultimoAcessoEm: null });
    render(<GestorContasInternas contasIniciais={[conta(), desativada]} usuarioAtualId={ADM} />);
    mocks.fetch.mockResolvedValueOnce(resJson({ conta: criada, senhaTemporaria: 'Tmp#Unica01!Loja26' }, 201));
    await u.type(screen.getByLabelText('Nome completo'), 'Ana Operacao'); await u.type(screen.getByLabelText('E-mail corporativo'), 'ana@volteletronicos.example'); await u.click(screen.getByRole('button', { name: 'Criar conta' }));
    const dlg = await screen.findByRole('dialog', { name: /Senha temporária/i });
    expect(within(dlg).getByTestId('senha-temporaria-valor')).toHaveTextContent('Tmp#Unica01!Loja26');
    expect(localStorage.length).toBe(0); expect(sessionStorage.length).toBe(0); expect(window.location.href).not.toContain('Tmp#Unica01!Loja26');
    await u.click(within(dlg).getByRole('button', { name: 'Copiar senha' })); expect(writeText).toHaveBeenCalledWith('Tmp#Unica01!Loja26');
    const live = within(dlg).getByRole('status'); expect(live).toHaveAttribute('aria-live', 'polite'); expect(live).toHaveTextContent(/copiada/i);
    await u.click(within(dlg).getByRole('button', { name: 'Fechar e ocultar senha' })); expect(screen.queryByRole('dialog')).toBeNull(); expect(screen.queryByText('Tmp#Unica01!Loja26')).toBeNull();
    mocks.fetch.mockResolvedValueOnce(resJson({ codigo: 'AUTO_DESATIVACAO_PROIBIDA', title: '409', detail: 'Propria' }, 409));
    await u.click(screen.getByRole('button', { name: 'Desativar Carla Admin' })); expect(await screen.findByRole('alert')).toHaveTextContent(/não pode desativar a própria conta/i);
    mocks.fetch.mockResolvedValueOnce(resJson({ codigo: 'ULTIMO_ADMINISTRADOR_ATIVO', title: '409', detail: 'Ultimo' }, 409));
    await u.selectOptions(screen.getByLabelText('Papel de Carla Admin'), 'OPERADOR_LOGISTICO'); expect(await screen.findByRole('alert')).toHaveTextContent(/último administrador ativo/i);
    mocks.fetch.mockResolvedValueOnce(resJson({ conta: { ...desativada, ativo: true, trocaSenhaObrigatoria: true }, senhaTemporaria: 'Tmp#Reativ02!Loja26' }));
    await u.click(screen.getByRole('button', { name: 'Reativar Bruno Inativo' })); expect(await screen.findByTestId('senha-temporaria-valor')).toHaveTextContent('Tmp#Reativ02!Loja26');
    await u.keyboard('{Escape}'); expect(screen.queryByText('Tmp#Reativ02!Loja26')).toBeNull();
    mocks.fetch.mockResolvedValueOnce(resJson({ usuarioId: OP2, senhaTemporaria: 'Tmp#Redef03!Loja26' }));
    await u.click(screen.getByRole('button', { name: 'Redefinir senha de Bruno Inativo' })); expect(await screen.findByTestId('senha-temporaria-valor')).toHaveTextContent('Tmp#Redef03!Loja26');
    await u.click(screen.getByRole('button', { name: 'Fechar e ocultar senha' })); expect(screen.queryByText('Tmp#Redef03!Loja26')).toBeNull();
  });
});
