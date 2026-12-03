import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), refresh: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh }) }));
import { atualizarConfiguracoesAdmin, atualizarRegiaoFreteAdmin } from '@/app/(admin)/admin/frete/actions';
import AdminFretePage from '@/app/(admin)/admin/frete/page';
import { EditorFreteLimites } from '@/components/admin/EditorFreteLimites';
import { listarRegioesFreteAdmin, obterConfiguracoesLojaAdmin, validarFaixasPesoContinuas, type ConfiguracoesLojaSaida, type RegiaoFreteSaida } from '@/lib/admin-frete';

const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: '423e4567-e89b-42d3-a456-426614174004', papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const regiaoMock = (d: number): RegiaoFreteSaida => ({ id: `123e4567-e89b-42d3-a456-42661417400${d}`, digitoCep: String(d), prazoEntregaDiasUteis: d + 2, faixas: [{ id: `223e4567-e89b-42d3-a456-42661417400${d}`, pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 1490 + d * 100 }, { id: `323e4567-e89b-42d3-a456-42661417400${d}`, pesoMinGramas: 1000, pesoMaxGramas: null, valorCentavos: 2990 + d * 100 }] });
const dezRegioes = (): RegiaoFreteSaida[] => Array.from({ length: 10 }, (_, i) => regiaoMock(i));
const configMock: ConfiguracoesLojaSaida = { freteGratisAcimaDeCentavos: 29900, maxUnidadesPorProduto: 5, maxPedidosAguardando: 3, parcelaMinimaCentavos: 5000, atualizadoEm: '2026-12-01T12:00:00Z' };
beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Frete e Limites Admin /admin/frete (M4-16)', () => {
  it('validarFaixasPesoContinuas aceita 0 g -> aberto e rejeita início != 0, buraco, sobreposição e última fechada', () => {
    expect(validarFaixasPesoContinuas([{ pesoMinGramas: 0, pesoMaxGramas: 500, valorCentavos: 1490 }, { pesoMinGramas: 500, pesoMaxGramas: null, valorCentavos: 2490 }])).toEqual([]);
    expect(validarFaixasPesoContinuas([{ pesoMinGramas: 100, pesoMaxGramas: null, valorCentavos: 1490 }])[0]?.mensagem).toMatch(/0 g/);
    expect(validarFaixasPesoContinuas([{ pesoMinGramas: 0, pesoMaxGramas: 500, valorCentavos: 1490 }, { pesoMinGramas: 600, pesoMaxGramas: null, valorCentavos: 2490 }])[0]?.mensagem).toMatch(/Buraco/i);
    expect(validarFaixasPesoContinuas([{ pesoMinGramas: 0, pesoMaxGramas: 500, valorCentavos: 1490 }, { pesoMinGramas: 400, pesoMaxGramas: null, valorCentavos: 2490 }])[0]?.mensagem).toMatch(/Sobreposição/i);
    expect(validarFaixasPesoContinuas([{ pesoMinGramas: 0, pesoMaxGramas: 500, valorCentavos: 1490 }])[0]?.mensagem).toMatch(/última faixa/i);
  });
  it('leituras BFF usam no-store e actions validam faixas/limites, gravam via PUT e tratam RFC 9457', async () => {
    mocks.fetch.mockResolvedValueOnce(resJson({ itens: dezRegioes() })).mockResolvedValueOnce(resJson(configMock));
    const [regioes, cfg] = await Promise.all([listarRegioesFreteAdmin(), obterConfiguracoesLojaAdmin()]);
    expect(regioes.itens).toHaveLength(10); expect(cfg.freteGratisAcimaDeCentavos).toBe(29900); expect(mocks.fetch.mock.calls[0]![1]).toMatchObject({ cache: 'no-store' }); expect(mocks.fetch.mock.calls[1]![1]).toMatchObject({ cache: 'no-store' }); mocks.fetch.mockClear();
    const buraco = await atualizarRegiaoFreteAdmin('0', { prazoEntregaDiasUteis: 2, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: 500, valorCentavos: 1490 }, { pesoMinGramas: 700, pesoMaxGramas: null, valorCentavos: 2990 }] });
    const cfgZero = await atualizarConfiguracoesAdmin({ freteGratisAcimaDeCentavos: 0, maxUnidadesPorProduto: 5, maxPedidosAguardando: 3, parcelaMinimaCentavos: 5000 });
    expect(!buraco.ok && buraco.errosFaixas?.[1]).toMatch(/Buraco/i); expect(!cfgZero.ok && cfgZero.errors?.freteGratisAcimaDeCentavos?.[0]).toMatch(/maior que zero/i); expect(mocks.fetch).not.toHaveBeenCalled();
    const atualizada = regiaoMock(0);
    mocks.fetch.mockResolvedValueOnce(resJson(atualizada)).mockResolvedValueOnce(resJson({ codigo: 'FAIXAS_FRETE_INVALIDAS', title: '422', detail: 'Inválidas' }, 422)).mockResolvedValueOnce(resJson({ ...configMock, maxUnidadesPorProduto: 8 }));
    expect(await atualizarRegiaoFreteAdmin('0', { prazoEntregaDiasUteis: 2, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 1490 }, { pesoMinGramas: 1000, pesoMaxGramas: null, valorCentavos: 2990 }] })).toEqual({ ok: true, regiao: atualizada });
    const f422 = await atualizarRegiaoFreteAdmin('0', { prazoEntregaDiasUteis: 2, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: null, valorCentavos: 1490 }] }); expect(!f422.ok && f422.erro).toMatch(/Revise as faixas de peso/i);
    expect(await atualizarConfiguracoesAdmin({ freteGratisAcimaDeCentavos: 29900, maxUnidadesPorProduto: 8, maxPedidosAguardando: 3, parcelaMinimaCentavos: 5000 })).toEqual({ ok: true, configuracoes: { ...configMock, maxUnidadesPorProduto: 8 } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/admin/frete');
  });
  it('AdminFretePage exige administrador e renderiza as 10 regiões de frete e os limites globais', async () => {
    mocks.jar.clear(); await expect(AdminFretePage()).rejects.toThrow('REDIRECT:/login?retorno=%2Fadmin%2Ffrete');
    mocks.jar.set('__Host-acesso', 'jwt-adm'); mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : u.endsWith('/configuracoes') ? configMock : { itens: dezRegioes() }));
    render(await AdminFretePage());
    const tabela = screen.getByRole('table'); expect(within(tabela).getAllByRole('row')).toHaveLength(11); expect(within(tabela).getByText('0xxxx-xxx')).toBeInTheDocument(); expect(within(tabela).getByText('9xxxx-xxx')).toBeInTheDocument(); expect(screen.getByLabelText('Frete grátis acima de R$ (D-11)')).toHaveValue('299,00');
  });
  it('EditorFreteLimites bloqueia buraco/sobreposição e limite <= 0, salva região válida e parâmetros', async () => {
    const u = userEvent.setup(), aoSalvarRegiao = vi.fn().mockResolvedValue({ ok: true, regiao: { ...regiaoMock(1), prazoEntregaDiasUteis: 5 } }), aoSalvarConfig = vi.fn().mockResolvedValue({ ok: true, configuracoes: { ...configMock, maxUnidadesPorProduto: 10 } });
    render(<EditorFreteLimites regioesIniciais={dezRegioes()} configuracoesIniciais={configMock} aoSalvarRegiao={aoSalvarRegiao} aoSalvarConfiguracoes={aoSalvarConfig} />);
    const maxUn = screen.getByLabelText('Máx. unidades por Produto (D-10)'); await u.clear(maxUn); await u.type(maxUn, '0'); await u.click(screen.getByRole('button', { name: 'Salvar parâmetros' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/maior que zero/i)); expect(aoSalvarConfig).not.toHaveBeenCalled();
    await u.clear(maxUn); await u.type(maxUn, '10'); await u.click(screen.getByRole('button', { name: 'Salvar parâmetros' })); await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Parâmetros da loja atualizados/i));
    await u.click(screen.getByRole('button', { name: 'Editar região 1xxxx-xxx' }));
    const f2 = screen.getByLabelText('Faixa 2: Peso mín. (g)'); await u.clear(f2); await u.type(f2, '1500'); await u.click(screen.getByRole('button', { name: 'Salvar região 1xxxx-xxx' }));
    await waitFor(() => expect(screen.getAllByRole('alert')[0]).toHaveTextContent(/Buraco/i)); expect(aoSalvarRegiao).not.toHaveBeenCalled();
    await u.clear(f2); await u.type(f2, '800'); await u.click(screen.getByRole('button', { name: 'Salvar região 1xxxx-xxx' }));
    await waitFor(() => expect(screen.getAllByRole('alert')[0]).toHaveTextContent(/Sobreposição/i)); expect(aoSalvarRegiao).not.toHaveBeenCalled();
    await u.clear(f2); await u.type(f2, '1000'); await u.click(screen.getByRole('button', { name: 'Salvar região 1xxxx-xxx' }));
    await waitFor(() => expect(aoSalvarRegiao).toHaveBeenCalledWith('1', expect.objectContaining({ prazoEntregaDiasUteis: 3 }))); expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });
});
