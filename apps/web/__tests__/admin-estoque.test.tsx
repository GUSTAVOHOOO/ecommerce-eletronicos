import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), refresh: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, useRouter: () => ({ refresh: mocks.refresh }) }));
import { registrarMovimentacaoEstoqueAdmin } from '@/app/(admin)/admin/produtos/[id]/estoque/actions';
import AdminEstoqueProdutoPage from '@/app/(admin)/admin/produtos/[id]/estoque/page';
import { FormMovimentacaoEstoque } from '@/components/admin/FormMovimentacaoEstoque';
import { listarMovimentacoesEstoqueAdmin } from '@/lib/admin-estoque';

const [PROD_1, MOV_1, MOV_2, USR_1] = ['123e4567-e89b-42d3-a456-426614174001', '223e4567-e89b-42d3-a456-426614174002', '323e4567-e89b-42d3-a456-426614174003', '423e4567-e89b-42d3-a456-426614174004'];
const resJson = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const adminConta = { id: USR_1, papel: 'ADMINISTRADOR', nome: 'Camila', email: 'adm@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const produto = { id: PROD_1, nome: 'SSD NVMe 2 TB', slug: 'ssd-nvme-2tb', marca: 'Volt Storage', descricao: 'Rápido', categoriaId: USR_1, categoriaNome: 'Hardware', subcategoriaId: MOV_1, subcategoriaNome: 'SSDs', precoCentavos: 89900, promocaoVigente: null, pesoGramas: 120, estoque: 3, estoqueMinimo: 5, abaixoEstoqueMinimo: true, garantiaContratualMeses: 36, ativo: true, notaMedia: null, totalAvaliacoes: 0, imagens: [], especificacoes: [], criadoEm: '2026-01-01T00:00:00Z', atualizadoEm: '2026-01-01T00:00:00Z' };
const mov = (id: string, tipo: 'ENTRADA' | 'RESERVA' | 'DEVOLUCAO' | 'AJUSTE', quantidade: number, estoqueResultante: number, motivo: string) => ({ id, produtoId: PROD_1, tipo, quantidade, estoqueResultante, motivo, pedidoId: null, autorId: USR_1, autorNome: 'Camila', criadoEm: '2026-12-01T12:00:00Z' });
const ledger = (estoqueAtual: number, page = 2, total = 45) => ({ produtoId: PROD_1, estoqueAtual, estoqueMinimo: 5, itens: [mov(MOV_1, 'ENTRADA', 10, 10, 'Nota 123'), mov(MOV_2, 'AJUSTE', -7, estoqueAtual, 'Contagem física')], page, size: 20, total });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.jar.set('__Host-acesso', 'jwt-adm'); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Estoque Admin /admin/produtos/[id]/estoque (M4-11)', () => {
  it('listarMovimentacoesEstoqueAdmin valida UUID, usa cache no-store e paginação', async () => {
    await expect(listarMovimentacoesEstoqueAdmin('invalido')).rejects.toThrow('NOT_FOUND');
    mocks.fetch.mockResolvedValueOnce(resJson(ledger(3, 2, 45)));
    const dados = await listarMovimentacoesEstoqueAdmin(PROD_1, { page: 2, size: 20 });
    expect(dados.itens).toHaveLength(2); expect(mocks.fetch.mock.calls[0]![0]).toBe(`http://api.test/v1/admin/produtos/${PROD_1}/movimentacoes-estoque?page=2&size=20`); expect(mocks.fetch.mock.calls[0]![1]).toMatchObject({ cache: 'no-store' });
  });
  it('registrarMovimentacaoEstoqueAdmin exige motivo, trata 409 negativo e revalida catalogo', async () => {
    const semMotivo = await registrarMovimentacaoEstoqueAdmin(PROD_1, { tipo: 'ENTRADA', quantidade: 5, motivo: '  ' });
    const entradaNeg = await registrarMovimentacaoEstoqueAdmin(PROD_1, { tipo: 'ENTRADA', quantidade: -1, motivo: 'Erro' });
    expect(!semMotivo.ok && semMotivo.errors?.motivo?.[0]).toMatch(/motivo/i); expect(!entradaNeg.ok && entradaNeg.errors?.quantidade?.[0]).toMatch(/positiva/i); expect(mocks.fetch).not.toHaveBeenCalled();
    const criada = mov(MOV_1, 'ENTRADA', 5, 8, 'Nota de compra 123');
    mocks.fetch.mockResolvedValueOnce(resJson(criada, 201)).mockResolvedValueOnce(resJson({ codigo: 'ESTOQUE_INSUFICIENTE', title: '409', detail: 'Negativo', estoqueAtual: 3 }, 409));
    expect(await registrarMovimentacaoEstoqueAdmin(PROD_1, { tipo: 'ENTRADA', quantidade: 5, motivo: 'Nota de compra 123' })).toEqual({ ok: true, movimentacao: criada });
    expect(mocks.updateTag).toHaveBeenCalledWith('catalogo'); expect(mocks.revalidatePath).toHaveBeenCalledWith(`/admin/produtos/${PROD_1}/estoque`);
    const neg = await registrarMovimentacaoEstoqueAdmin(PROD_1, { tipo: 'AJUSTE', quantidade: -10, motivo: 'Avaria grave' });
    expect(!neg.ok && neg.erro).toMatch(/negativo.*3 unidade/i); expect(!neg.ok && neg.errors?.quantidade?.[0]).toMatch(/negativo/i); expect(mocks.updateTag).toHaveBeenCalledTimes(1);
  });
  it('AdminEstoqueProdutoPage exige admin, exibe alerta de estoque mínimo, ledger e paginação', async () => {
    mocks.jar.clear();
    await expect(AdminEstoqueProdutoPage({ params: Promise.resolve({ id: PROD_1 }), searchParams: Promise.resolve({}) })).rejects.toThrow(`REDIRECT:/login?retorno=%2Fadmin%2Fprodutos%2F${PROD_1}%2Festoque`);
    mocks.jar.set('__Host-acesso', 'jwt-adm');
    const mockPagina = (est: number, page: number, total: number) => mocks.fetch.mockImplementation(async (u: string) => resJson(u.endsWith('/conta') ? adminConta : u.includes('/movimentacoes-estoque') ? ledger(est, page, total) : { ...produto, estoque: est }));
    mockPagina(3, 2, 45);
    render(await AdminEstoqueProdutoPage({ params: Promise.resolve({ id: PROD_1 }), searchParams: Promise.resolve({ page: '2' }) }));
    expect(screen.getByRole('heading', { name: 'Estoque: SSD NVMe 2 TB' })).toBeInTheDocument(); expect(screen.getByRole('status')).toHaveTextContent(/Alerta de estoque mínimo.*3 un\./i);
    expect(within(screen.getByRole('table')).getByText('Nota 123')).toBeInTheDocument(); expect(screen.getByText(/Página 2 de 3 · 45 movimentações/)).toBeInTheDocument(); expect(screen.getByRole('link', { name: 'Próxima' })).toHaveAttribute('href', `/admin/produtos/${PROD_1}/estoque?page=3`);
    cleanup(); mockPagina(12, 1, 2);
    render(await AdminEstoqueProdutoPage({ params: Promise.resolve({ id: PROD_1 }), searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('FormMovimentacaoEstoque valida motivo obrigatório, exibe erro negativo e atualiza ao gravar', async () => {
    const u = userEvent.setup(), aoEnviar = vi.fn().mockResolvedValueOnce({ ok: false, erro: 'Ajuste recusado: negativo.', errors: { quantidade: ['Ajuste recusado (RN-EST-01): o estoque não pode ficar negativo.'] } }).mockResolvedValueOnce({ ok: true, movimentacao: mov(MOV_1, 'AJUSTE', -1, 2, 'Avaria') });
    render(<FormMovimentacaoEstoque produtoId={PROD_1} estoqueAtual={3} aoEnviar={aoEnviar} />);
    await u.type(screen.getByLabelText('Quantidade'), '5'); await u.click(screen.getByRole('button', { name: 'Gravar movimentação' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/Informe o motivo/i)); expect(aoEnviar).not.toHaveBeenCalled();
    await u.selectOptions(screen.getByLabelText('Tipo de movimentação'), 'AJUSTE'); await u.clear(screen.getByLabelText('Quantidade')); await u.type(screen.getByLabelText('Quantidade'), '-5'); await u.type(screen.getByLabelText('Motivo obrigatório'), 'Avaria');
    await u.click(screen.getByRole('button', { name: 'Gravar movimentação' })); await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/negativo/i));
    await u.clear(screen.getByLabelText('Quantidade')); await u.type(screen.getByLabelText('Quantidade'), '-1'); await u.click(screen.getByRole('button', { name: 'Gravar movimentação' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Novo estoque: 2 unidade/i)); expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});
