import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), revalidatePath: vi.fn(), replace: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); } }), headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, useRouter: () => ({ replace: mocks.replace }) }));
import DetalhePedidoOperacaoPage from '@/app/(logistica)/operacao/pedidos/[id]/page';
import { registrarOcorrencia } from '@/app/(logistica)/operacao/pedidos/actions';
import { FormOcorrencia } from '@/components/operacao/FormOcorrencia';

const [ID, ID2, ID3, ID4] = ['123e4567-e89b-42d3-a456-426614174011', '123e4567-e89b-42d3-a456-426614174012', '123e4567-e89b-42d3-a456-426614174013', '123e4567-e89b-42d3-a456-426614174014'];
const operador = { id: ID, papel: 'OPERADOR_LOGISTICO', nome: 'Rafael Souza', email: 'op@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const occAberta = { id: ID4, pedidoId: ID, numeroPedido: 381, tipo: 'ESTOQUE_DIVERGENTE' as const, descricao: 'Falta 1 unidade na prateleira B-04.', status: 'ABERTA' as const, abertaPorId: ID, abertaPorNome: 'Rafael Souza', resolucao: null, observacaoResolucao: null, resolvidaPorId: null, resolvidaPorNome: null, resolvidaEm: null, criadoEm: '2026-11-26T19:20:00Z' };
const occResolvida = { ...occAberta, id: ID3, tipo: 'AVARIA' as const, descricao: 'Caixa amassada substituída.', status: 'RESOLVIDA' as const, resolucao: 'SEPARACAO_LIBERADA' as const, observacaoResolucao: 'Lote trocado.', resolvidaPorId: ID2, resolvidaPorNome: 'Admin', resolvidaEm: '2026-11-25T15:00:00Z' };
const pedidoBase = { id: ID, numero: 381, status: 'PAGO' as const, atrasado: true, pagoEm: '2026-11-23T12:14:00Z', enviadoEm: null, entregueEm: null, prazoEntregaDiasUteis: 5, transportadora: null, codigoRastreio: null, enderecoEntrega: { destinatario: 'Ana Lima', cep: '01310100', logradouro: 'Av Paulista', numero: '100', complemento: 'Apto 12', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' }, itens: [{ id: ID2, produtoId: ID3, produtoNome: 'SSD 2TB Pro', produtoMarca: 'Volt', quantidade: 2, precoUnitarioOriginalCentavos: 89900, precoUnitarioCentavos: 89900, promocaoId: null, descontoCupomCentavos: 0, totalCentavos: 179800, pesoUnitarioGramas: 120 }], historico: [{ id: ID3, statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'PAGO', autorPapel: 'SISTEMA', observacao: 'PIX aprovado.', criadoEm: '2026-11-23T12:14:00Z' }], ocorrencias: [occResolvida] };
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Detalhe do pedido do operador e registrar ocorrência (M3-18)', () => {
  it('renderiza PAGO sem ocorrência com botão, formulário, atraso, itens, endereço, histórico e valida id/RBAC', async () => {
    await expect(DetalhePedidoOperacaoPage({ params: Promise.resolve({ id: ID }) })).rejects.toThrow(`REDIRECT:/login?retorno=${encodeURIComponent(`/operacao/pedidos/${ID}`)}`);
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson(operador));
    await expect(DetalhePedidoOperacaoPage({ params: Promise.resolve({ id: 'nao-uuid' }) })).rejects.toThrow('NOT_FOUND');
    mocks.fetch.mockResolvedValueOnce(resJson(operador)).mockResolvedValueOnce(resJson(pedidoBase));
    render(await DetalhePedidoOperacaoPage({ params: Promise.resolve({ id: ID }) }));
    expect(screen.getByRole('heading', { name: /Pedido #381/ })).toBeInTheDocument();
    expect(screen.getByText('Atrasado: mais de 2 dias úteis')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Voltar para a fila/ })).toHaveAttribute('href', '/operacao/pedidos');
    expect(screen.getByText('SSD 2TB Pro')).toBeInTheDocument(); expect(screen.getByText('2 un.')).toBeInTheDocument(); expect(screen.getByText(/01310-100/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Linha do Tempo do Histórico do Pedido' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ocorrências anteriores' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Iniciar separação' })).toBeInTheDocument(); expect(screen.getByRole('heading', { name: 'Registrar Ocorrência' })).toBeInTheDocument();
  });
  it('com ocorrência aberta exibe destaque de bloqueio e omite formulário e botão de separar', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson(operador)).mockResolvedValueOnce(resJson({ ...pedidoBase, atrasado: false, ocorrencias: [occAberta, occResolvida] }));
    render(await DetalhePedidoOperacaoPage({ params: Promise.resolve({ id: ID }) }));
    expect(screen.getByRole('heading', { name: 'Ocorrência aberta: Estoque divergente' })).toBeInTheDocument();
    expect(screen.getByText('Falta 1 unidade na prateleira B-04.')).toBeInTheDocument(); expect(screen.getByText(/expedição ficam bloqueadas/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Iniciar separação' })).not.toBeInTheDocument(); expect(screen.queryByLabelText('Tipo da Ocorrência')).not.toBeInTheDocument();
  });
  it('FormOcorrencia valida campos acessíveis, contador 5..1000, sucesso em aria-live, erro 409/campo e oculta em ENVIADO', async () => {
    const u = userEvent.setup();
    const { rerender } = render(<FormOcorrencia pedidoId={ID} status="ENVIADO" temOcorrenciaAberta={false} />);
    expect(screen.queryByLabelText('Tipo da Ocorrência')).not.toBeInTheDocument();
    const aoRegistrar = vi.fn().mockResolvedValueOnce({ ok: false, errors: { descricao: ['Detalhe insuficiente.'] } }).mockResolvedValueOnce({ ok: false, erro: 'Já existe uma ocorrência aberta para este pedido.' }).mockResolvedValueOnce({ ok: true, ocorrencia: occAberta });
    rerender(<FormOcorrencia pedidoId={ID} status="EM_SEPARACAO" temOcorrenciaAberta={false} aoRegistrar={aoRegistrar} />);
    await u.click(screen.getByRole('button', { name: 'Registrar Ocorrência' }));
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText('Tipo da Ocorrência')).toHaveAttribute('aria-describedby', 'tipo-erro');
    expect(screen.getByLabelText('Descrição do problema')).toHaveAttribute('aria-describedby', 'descricao-contador descricao-erro');
    await u.selectOptions(screen.getByLabelText('Tipo da Ocorrência'), 'AVARIA');
    await u.type(screen.getByLabelText('Descrição do problema'), 'Embalagem rasgada.');
    expect(screen.getByText('18/1000 (mín. 5)')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Registrar Ocorrência' }));
    expect(await screen.findByText('Detalhe insuficiente.')).toHaveAttribute('role', 'alert');
    await u.click(screen.getByRole('button', { name: 'Registrar Ocorrência' }));
    expect(await screen.findByText('Já existe uma ocorrência aberta para este pedido.')).toHaveAttribute('role', 'alert');
    await u.click(screen.getByRole('button', { name: 'Registrar Ocorrência' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Ocorrência registrada/));
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  });
  it('action registrarOcorrencia valida curta/longa, trata 201, 409 ja aberta, 409 cancelado/status, 422 por campo e 403', async () => {
    expect(await registrarOcorrencia('nao-uuid', { tipo: 'AVARIA', descricao: 'Texto válido' })).toEqual({ ok: false, erro: 'Pedido inválido.' });
    expect((await registrarOcorrencia(ID, { tipo: 'AVARIA', descricao: 'curt' })).ok).toBe(false);
    expect((await registrarOcorrencia(ID, { tipo: 'AVARIA', descricao: 'a'.repeat(1001) })).ok).toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson(occAberta, 201)).mockResolvedValueOnce(resJson({ status: 409, codigo: 'OCORRENCIA_JA_ABERTA', title: '409', detail: 'Já aberta' }, 409)).mockResolvedValueOnce(resJson({ status: 409, codigo: 'TRANSICAO_INVALIDA', title: '409', detail: 'Cancelado' }, 409)).mockResolvedValueOnce(resJson({ id: ID, status: 'CANCELADO' })).mockResolvedValueOnce(resJson({ status: 409, codigo: 'TRANSICAO_INVALIDA', title: '409', detail: 'Enviado' }, 409)).mockResolvedValueOnce(resJson({ id: ID, status: 'ENVIADO' })).mockResolvedValueOnce(resJson({ status: 422, codigo: 'VALIDACAO_ENTRADA', title: '422', detail: 'Inválido', erros: [{ campo: 'descricao', mensagem: 'Descrição inválida.' }] }, 422)).mockResolvedValueOnce(resJson({ status: 403, codigo: 'ACESSO_NEGADO', title: '403', detail: 'Restrito' }, 403));
    expect(await registrarOcorrencia(ID, { tipo: 'ESTOQUE_DIVERGENTE', descricao: 'Falta 1 unidade na prateleira.' })).toEqual({ ok: true, ocorrencia: occAberta });
    expect(mocks.fetch.mock.calls[0]![0]).toBe(`http://api.test/v1/operacao/pedidos/${ID}/ocorrencias`);
    expect(await registrarOcorrencia(ID, { tipo: 'AVARIA', descricao: 'Caixa avariada.' })).toEqual({ ok: false, erro: 'Já existe uma ocorrência aberta para este pedido.', conflito: 'ocorrencia-aberta' });
    expect(await registrarOcorrencia(ID, { tipo: 'AVARIA', descricao: 'Caixa avariada.' })).toEqual({ ok: false, erro: 'Este pedido foi cancelado e a ocorrência não foi gravada.', conflito: 'ocorrencia-cancelado' });
    expect(await registrarOcorrencia(ID, { tipo: 'AVARIA', descricao: 'Caixa avariada.' })).toEqual({ ok: false, erro: 'Somente pedidos em Pago ou Em Separação podem registrar ocorrência.' });
    expect(await registrarOcorrencia(ID, { tipo: 'AVARIA', descricao: 'Caixa avariada.' })).toEqual({ ok: false, errors: { descricao: ['Descrição inválida.'] } });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/operacao/pedidos');
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/operacao/pedidos/${ID}`);
    await expect(registrarOcorrencia(ID, { tipo: 'AVARIA', descricao: 'Caixa avariada.' })).rejects.toThrow('REDIRECT:/acesso-negado');
  });
  it('FormOcorrencia mantém alerta 409 visível quando status muda para CANCELADO e persiste via ?conflito=ocorrencia-cancelado', async () => {
    const u = userEvent.setup();
    const msg = 'Este pedido foi cancelado e a ocorrência não foi gravada.';
    const aoRegistrar = vi.fn().mockResolvedValueOnce({ ok: false, erro: msg, conflito: 'ocorrencia-cancelado' });
    const { rerender, unmount } = render(<FormOcorrencia pedidoId={ID} status="PAGO" temOcorrenciaAberta={false} aoRegistrar={aoRegistrar} />);
    await u.selectOptions(screen.getByLabelText('Tipo da Ocorrência'), 'AVARIA');
    await u.type(screen.getByLabelText('Descrição do problema'), 'Embalagem rasgada.');
    await u.click(screen.getByRole('button', { name: 'Registrar Ocorrência' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(msg));
    expect(mocks.replace).toHaveBeenCalledWith(`/operacao/pedidos/${ID}?conflito=ocorrencia-cancelado`, { scroll: false });
    rerender(<FormOcorrencia pedidoId={ID} status="CANCELADO" temOcorrenciaAberta={false} aoRegistrar={aoRegistrar} />);
    expect(screen.getByRole('alert')).toHaveTextContent(msg);
    expect(screen.queryByLabelText('Tipo da Ocorrência')).not.toBeInTheDocument();
    unmount();
    mocks.jar.set('__Host-acesso', 'jwt-op');
    mocks.fetch.mockResolvedValueOnce(resJson(operador)).mockResolvedValueOnce(resJson({ ...pedidoBase, status: 'CANCELADO', ocorrencias: [] }));
    render(await DetalhePedidoOperacaoPage({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({ conflito: 'ocorrencia-cancelado' }) }));
    expect(screen.getByRole('alert')).toHaveTextContent(msg);
  });
});
