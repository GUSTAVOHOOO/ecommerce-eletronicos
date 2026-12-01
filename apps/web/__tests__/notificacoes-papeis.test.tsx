import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, notFound: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/components/AlternadorTema', () => ({ AlternadorTema: () => <div data-testid="alternador-tema" /> }));
import AdminNotificacoesPage from '@/app/(admin)/admin/notificacoes/page';
import OperacaoNotificacoesPage from '@/app/(logistica)/operacao/notificacoes/page';
import type { NotificacaoSaida } from '@/lib/notificacoes';

const [USR_1, ID_1, ID_2, PED_1, PROD_1, OCOR_1] = ['123e4567-e89b-42d3-a456-426614174000', '123e4567-e89b-42d3-a456-426614174001', '123e4567-e89b-42d3-a456-426614174002', '123e4567-e89b-42d3-a456-426614174010', '123e4567-e89b-42d3-a456-426614174020', '123e4567-e89b-42d3-a456-426614174030'];
const conta = (papel: 'CLIENTE' | 'OPERADOR_LOGISTICO' | 'ADMINISTRADOR') => ({ id: USR_1, papel, nome: 'Camila Duarte', email: 'u@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' });
const NOTIF_OP: NotificacaoSaida = { id: ID_1, tipo: 'PEDIDO_PAGO', titulo: 'Novo pedido pago #381', texto: 'Pronto para separação.', pedidoId: PED_1, produtoId: null, ocorrenciaId: null, lidaEm: null, criadoEm: '2026-11-28T10:00:00Z' };
const NOTIF_ADM: NotificacaoSaida = { id: ID_2, tipo: 'OCORRENCIA_ABERTA', titulo: 'Ocorrência aberta no Pedido #402', texto: 'AVARIA: Caixa danificada.', pedidoId: PED_1, produtoId: PROD_1, ocorrenciaId: OCOR_1, lidaEm: null, criadoEm: '2026-11-28T11:00:00Z' };
const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Notificações do Operador e Administrador (M3-20)', () => {
  it('OperacaoNotificacoesPage aplica RBAC com retorno próprio, lê searchParams e linka para /operacao/pedidos/{id}', async () => {
    const sp = Promise.resolve({ page: '2', apenasNaoLidas: '1' });
    await expect(OperacaoNotificacoesPage({ searchParams: sp })).rejects.toThrow('REDIRECT:/login?retorno=%2Foperacao%2Fnotificacoes');
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('CLIENTE'))).mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR')));
    await expect(OperacaoNotificacoesPage({ searchParams: sp })).rejects.toThrow('REDIRECT:/acesso-negado');
    await expect(OperacaoNotificacoesPage({ searchParams: sp })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('OPERADOR_LOGISTICO'))).mockResolvedValueOnce(jsonRes({ itens: [NOTIF_OP], page: 2, size: 20, total: 21, totalNaoLidas: 1 }));
    render(await OperacaoNotificacoesPage({ searchParams: sp }));
    expect(mocks.fetch.mock.calls.at(-1)?.[0]).toBe('http://api.test/v1/notificacoes?page=2&apenasNaoLidas=true');
    const item = screen.getByRole('listitem');
    expect(within(item).getByText('Novo pedido pago #381')).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: 'Abrir Pedido' })).toHaveAttribute('href', `/operacao/pedidos/${PED_1}`);
    expect(screen.getByRole('link', { name: 'Todas' })).toHaveAttribute('href', '/operacao/notificacoes');
    cleanup();
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('OPERADOR_LOGISTICO'))).mockResolvedValueOnce(jsonRes({ itens: [], page: 1, size: 20, total: 0, totalNaoLidas: 0 }));
    render(await OperacaoNotificacoesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('link', { name: 'Ir para Fila de Pedidos' })).toHaveAttribute('href', '/operacao/pedidos');
  });

  it('AdminNotificacoesPage aplica RBAC com retorno próprio, exibe cabeçalho simples e omite links sem rota admin', async () => {
    const sp = Promise.resolve({ page: '0', apenasNaoLidas: 'false' });
    await expect(AdminNotificacoesPage({ searchParams: sp })).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Fnotificacoes');
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('CLIENTE'))).mockResolvedValueOnce(jsonRes(conta('OPERADOR_LOGISTICO')));
    await expect(AdminNotificacoesPage({ searchParams: sp })).rejects.toThrow('REDIRECT:/acesso-negado');
    await expect(AdminNotificacoesPage({ searchParams: sp })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    mocks.fetch.mockResolvedValueOnce(jsonRes(conta('ADMINISTRADOR'))).mockResolvedValueOnce(jsonRes({ itens: [NOTIF_ADM], page: 1, size: 20, total: 1, totalNaoLidas: 1 }));
    render(await AdminNotificacoesPage({ searchParams: sp }));
    expect(mocks.fetch.mock.calls.at(-1)?.[0]).toBe('http://api.test/v1/notificacoes?page=1');
    expect(screen.getByText('Painel do Administrador')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
    const item = screen.getByRole('listitem');
    expect(within(item).getByText('Ocorrência aberta no Pedido #402')).toBeInTheDocument();
    expect(within(item).getByText('AVARIA: Caixa danificada.')).toBeInTheDocument();
    expect(within(item).queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Não lidas/i })).toHaveAttribute('href', '/admin/notificacoes?apenasNaoLidas=1');
  });
});
