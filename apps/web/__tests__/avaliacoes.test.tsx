import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => <header data-testid="cabecalho" /> }));
import MinhasAvaliacoesPage from '@/app/(cliente)/avaliacoes/page';
import { FormAvaliacao } from '@/components/avaliacoes/FormAvaliacao';
import { ListaAvaliacoesCliente } from '@/components/avaliacoes/ListaAvaliacoesCliente';
import { avaliacaoClienteSaidaSchema, listarMinhasAvaliacoes, salvarAvaliacaoEntradaSchema, type AvaliacaoClienteSaida } from '@/lib/avaliacoes';

const [AV1, AV2, P1, P2] = ['90000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002'];
const CLIENTE = { id: AV1, papel: 'CLIENTE', nome: 'Ana', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const VISIVEL: AvaliacaoClienteSaida = { id: AV1, produtoId: P1, produtoSlug: 'monitor-qhd-27', produtoNome: 'Monitor QHD 27"', nota: 5, comentario: 'Imagem excelente.', oculta: false, motivoOcultacao: null, criadoEm: '2026-11-20T14:00:00Z', atualizadoEm: '2026-11-20T14:00:00Z' };
const OCULTA: AvaliacaoClienteSaida = { id: AV2, produtoId: P2, produtoSlug: 'mouse-sem-fio', produtoNome: 'Mouse Sem Fio', nota: 2, comentario: 'Texto removido.', oculta: true, motivoOcultacao: 'Linguagem inadequada.', criadoEm: '2026-11-18T10:00:00Z', atualizadoEm: '2026-11-19T10:00:00Z' };
const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Avaliações BFF, FormAvaliacao e tela /avaliacoes (M3-15)', () => {
  it('listarMinhasAvaliacoes usa no-store, Bearer e Zod; redireciona 401 e valida SalvarAvaliacaoEntrada', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ itens: [VISIVEL], page: 2, size: 10, total: 11 }));
    expect((await listarMinhasAvaliacoes({ page: 2, size: 10, retorno: '/avaliacoes' })).itens[0]?.nota).toBe(5);
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect([url, init.cache, new Headers(init.headers).get('authorization')]).toEqual(['http://api.test/v1/avaliacoes/minhas?page=2&size=10', 'no-store', 'Bearer jwt-cli']);
    mocks.fetch.mockResolvedValueOnce(jsonRes({ itens: [{ id: 'ruim' }] }));
    await expect(listarMinhasAvaliacoes()).rejects.toThrow();
    mocks.fetch.mockResolvedValueOnce(jsonRes({ codigo: 'NAO_AUTENTICADO', title: '401', detail: 'Expirada' }, 401));
    await expect(listarMinhasAvaliacoes({ retorno: '/avaliacoes' })).rejects.toThrow('REDIRECT:/sessao-expirada?retorno=%2Favaliacoes');
    expect([avaliacaoClienteSaidaSchema.safeParse(VISIVEL).success, avaliacaoClienteSaidaSchema.safeParse(Object.fromEntries(Object.entries(VISIVEL).filter(([k]) => k !== 'produtoSlug'))).success]).toEqual([true, false]);
    expect([salvarAvaliacaoEntradaSchema.safeParse({ nota: 5, comentario: 'a'.repeat(2000) }).success, salvarAvaliacaoEntradaSchema.safeParse({ nota: 3, comentario: null }).success]).toEqual([true, true]);
    expect([salvarAvaliacaoEntradaSchema.safeParse({ nota: 0 }).success, salvarAvaliacaoEntradaSchema.safeParse({ nota: 4.5 }).success, salvarAvaliacaoEntradaSchema.safeParse({ nota: 5, comentario: 'a'.repeat(2001) }).success]).toEqual([false, false, false]);
  });

  it('FormAvaliacao seleciona estrelas por clique e teclado, valida nota, conta 2.000 e bloqueia acima do limite', async () => {
    const u = userEvent.setup(), aoEnviar = vi.fn();
    render(<FormAvaliacao aoEnviar={aoEnviar} textoBotao="Enviar nota" />);
    const grupo = screen.getByRole('group', { name: /Nota de 1 a 5 estrelas/i });
    expect(within(grupo).getAllByRole('radio').map((r) => [r.getAttribute('name'), r.closest('label')?.textContent])).toEqual([['nota', '1 estrela'], ['nota', '2 estrelas'], ['nota', '3 estrelas'], ['nota', '4 estrelas'], ['nota', '5 estrelas']]);
    await u.click(screen.getByRole('button', { name: 'Enviar nota' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Selecione uma nota/i);
    await u.click(within(grupo).getByRole('radio', { name: '3 estrelas' }));
    await u.keyboard('{ArrowRight}');
    expect(within(grupo).getByRole('radio', { name: '4 estrelas' })).toBeChecked();
    await u.keyboard('{ArrowLeft}');
    expect(within(grupo).getByRole('radio', { name: '3 estrelas' })).toBeChecked();
    expect(screen.getByText('Nota selecionada: 3 estrelas.')).toBeInTheDocument();
    const textarea = screen.getByLabelText('Comentário (opcional)');
    expect(screen.getByText('0/2000')).toHaveAttribute('aria-live', 'polite');
    fireEvent.change(textarea, { target: { value: 'x'.repeat(2001) } });
    const erroLimite = screen.getByRole('alert');
    expect([screen.getByText('2001/2000').textContent, textarea.getAttribute('aria-invalid')]).toEqual(['2001/2000', 'true']);
    expect(textarea.getAttribute('aria-describedby')).toContain(erroLimite.id);
    expect(screen.getByRole('button', { name: 'Enviar nota' })).toBeDisabled();
    fireEvent.submit(textarea.closest('form')!);
    expect(aoEnviar).not.toHaveBeenCalled();
    fireEvent.change(textarea, { target: { value: 'x'.repeat(2000) } });
    await u.click(screen.getByRole('button', { name: 'Enviar nota' }));
    expect(aoEnviar).toHaveBeenCalledWith({ nota: 3, comentario: 'x'.repeat(2000) });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('ListaAvaliacoesCliente exibe avaliação oculta com motivo e aviso da média, link PDP, edição preenchida, paginação e vazio', async () => {
    const u = userEvent.setup();
    const { rerender } = render(<ListaAvaliacoesCliente avaliacoes={[VISIVEL, OCULTA]} paginaAtual={1} totalItens={2} itensPorPagina={20} />);
    expect(screen.getByRole('link', { name: 'Monitor QHD 27"' })).toHaveAttribute('href', '/produtos/monitor-qhd-27');
    expect(screen.getByText(/não entra na nota média/i)).toBeInTheDocument();
    expect(screen.getByText(/Motivo: Linguagem inadequada\./i)).toBeInTheDocument();
    expect(screen.getByText('Página 1 de 1 · 2 avaliações')).toBeInTheDocument();
    await u.click(screen.getAllByRole('button', { name: 'Editar' })[0]!);
    expect(screen.getByRole('radio', { name: '5 estrelas' })).toBeChecked();
    expect(screen.getByLabelText('Comentário (opcional)')).toHaveValue('Imagem excelente.');
    rerender(<ListaAvaliacoesCliente avaliacoes={[]} paginaAtual={1} totalItens={0} itensPorPagina={20} />);
    expect(screen.getByText(/produtos de pedidos entregues podem ser avaliados/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para Meus Pedidos' })).toHaveAttribute('href', '/pedidos');
  });

  it('MinhasAvaliacoesPage exige papel CLIENTE com retorno /avaliacoes e renderiza lista autenticada', async () => {
    await expect(MinhasAvaliacoesPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/login?retorno=%2Favaliacoes');
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(jsonRes({ ...CLIENTE, papel: 'OPERADOR_LOGISTICO' }));
    await expect(MinhasAvaliacoesPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(jsonRes(CLIENTE)).mockResolvedValueOnce(jsonRes({ itens: [VISIVEL], page: 1, size: 20, total: 1 }));
    render(await MinhasAvaliacoesPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { name: 'Minhas Avaliações' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Monitor QHD 27"' })).toHaveAttribute('href', '/produtos/monitor-qhd-27');
    expect(screen.getByText('Página 1 de 1 · 1 avaliação')).toBeInTheDocument();
  });
});
