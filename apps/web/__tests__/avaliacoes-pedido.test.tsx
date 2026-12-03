import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), headers: vi.fn(), fetch: vi.fn(), revalidatePath: vi.fn(), updateTag: vi.fn(), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined), set: (n: string, v: string) => { if (v) mocks.jar.set(n, v); else mocks.jar.delete(n); } }), headers: mocks.headers }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath, updateTag: mocks.updateTag }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
import { criarAvaliacao, editarAvaliacao } from '@/app/(cliente)/avaliacoes/actions';
import { AvaliacoesPedido } from '@/components/avaliacoes/AvaliacoesPedido';
import type { AvaliacaoClienteSaida } from '@/lib/avaliacoes';

const [PED, P1, P2, AV1, AV2] = ['123e4567-e89b-42d3-a456-426614174010', '40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000002'];
const AV_SAIDA: AvaliacaoClienteSaida = { id: AV1, produtoId: P1, produtoSlug: 'monitor-ips-27', produtoNome: 'Monitor IPS 27', nota: 5, comentario: 'Excelente!', oculta: false, motivoOcultacao: null, criadoEm: '2026-11-28T10:00:00Z', atualizadoEm: '2026-11-28T10:00:00Z' };
const AV_EDITADA: AvaliacaoClienteSaida = { ...AV_SAIDA, nota: 4, comentario: 'Muito bom.' };
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); mocks.headers.mockResolvedValue(new Headers()); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Server Actions criarAvaliacao e editarAvaliacao (M3-19)', () => {
  it('cria (201) e edita (200) chamando updateTag(catalogo + avaliacoes:produtoId) e revalidatePath', async () => {
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson(AV_SAIDA, 201)).mockResolvedValueOnce(resJson(AV_EDITADA, 200)).mockResolvedValueOnce(resJson({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: '404', detail: 'Inexistente' }, 404));
    expect(await criarAvaliacao(P1, { nota: 5, comentario: 'Excelente!' }, { pedidoId: PED })).toEqual({ ok: true, avaliacao: AV_SAIDA, aviso: 'Avaliação publicada com sucesso.' });
    expect([mocks.fetch.mock.calls[0]![0], mocks.fetch.mock.calls[0]![1].method, mocks.fetch.mock.calls[0]![1].cache]).toEqual([`http://api.test/v1/produtos/${P1}/avaliacoes`, 'POST', 'no-store']);
    expect(mocks.updateTag).toHaveBeenCalledWith('catalogo');
    expect(mocks.updateTag).toHaveBeenCalledWith(`avaliacoes:${P1}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/avaliacoes');
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/pedidos/${PED}`);
    expect(await editarAvaliacao(AV1, { nota: 4, comentario: 'Muito bom.' })).toEqual({ ok: true, avaliacao: AV_EDITADA, aviso: 'Avaliação atualizada com sucesso.' });
    expect([mocks.fetch.mock.calls[1]![0], mocks.fetch.mock.calls[1]![1].method]).toEqual([`http://api.test/v1/avaliacoes/${AV1}`, 'PATCH']);
    expect(await editarAvaliacao(AV1, { nota: 4 })).toEqual({ ok: false, erro: 'Avaliação não encontrada.' });
  });

  it('trata 409 duplicata -> jaAvaliado (+ avaliacaoId), 422 por campo, Zod e 403 pedido não entregue', async () => {
    expect(await criarAvaliacao('invalido', { nota: 5 })).toEqual({ ok: false, erro: 'Produto inválido.' });
    expect((await criarAvaliacao(P1, { nota: 0 })).ok).toBe(false);
    expect(mocks.fetch).not.toHaveBeenCalled();
    mocks.jar.set('__Host-acesso', 'jwt-cli');
    mocks.fetch.mockResolvedValueOnce(resJson({ status: 409, codigo: 'AVALIACAO_JA_EXISTE', title: 'Conflito', detail: 'Já existe', avaliacaoId: AV1 }, 409));
    expect(await criarAvaliacao(P1, { nota: 5 }, { pedidoId: PED })).toMatchObject({ ok: false, jaAvaliado: true, avaliacaoId: AV1 });
    mocks.fetch.mockResolvedValueOnce(resJson({ status: 422, codigo: 'VALIDACAO_ENTRADA', title: 'Inválido', detail: 'Campos inválidos', erros: [{ campo: 'comentario', mensagem: 'Comentário excede o limite.' }] }, 422));
    expect(await criarAvaliacao(P1, { nota: 5, comentario: 'ok' })).toEqual({ ok: false, erro: 'Comentário excede o limite.', errors: { comentario: ['Comentário excede o limite.'] } });
    mocks.fetch.mockResolvedValueOnce(resJson({ status: 403, codigo: 'AVALIACAO_NAO_PERMITIDA', title: 'Proibido', detail: 'Sem pedido entregue' }, 403));
    expect(await criarAvaliacao(P1, { nota: 5 })).toEqual({ ok: false, erro: 'Você só pode avaliar produtos de pedidos já entregues.' });
    expect(mocks.redirect).not.toHaveBeenCalled();
    mocks.fetch.mockResolvedValueOnce(resJson({ status: 403, codigo: 'ACESSO_NEGADO', title: '403', detail: 'Restrito' }, 403));
    await expect(criarAvaliacao(P1, { nota: 5 })).rejects.toThrow('REDIRECT:/acesso-negado');
  });
});

describe('AvaliacoesPedido (M3-19)', () => {
  const ITENS = [{ id: '1', produtoId: P1, produtoSlug: 'monitor-ips-27', produtoNome: 'Monitor IPS 27' }, { id: '2', produtoId: P2, produtoNome: 'Cabo DP 2m' }];
  it.each(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'CANCELADO'] as const)('omite botão Avaliar quando status é %s', (status) => {
    render(<AvaliacoesPedido pedidoId={PED} status={status} itens={ITENS} />);
    expect(screen.queryByRole('button', { name: /Avaliar/i })).not.toBeInTheDocument();
  });

  it('em ENTREGUE mostra Avaliar para novo item, Editar avaliação para item já avaliado e alterna para edição em 409', async () => {
    const u = userEvent.setup();
    const aoCriar = vi.fn().mockResolvedValueOnce({ ok: false as const, jaAvaliado: true as const, avaliacaoId: AV2, erro: 'Você já avaliou este produto. Edite a avaliação existente.' });
    const aoEditar = vi.fn().mockResolvedValue({ ok: true as const, avaliacao: AV_EDITADA, aviso: 'Avaliação atualizada com sucesso.' });
    render(<AvaliacoesPedido pedidoId={PED} status="ENTREGUE" itens={ITENS} avaliacoesExistentes={[AV_SAIDA]} aoCriar={aoCriar} aoEditar={aoEditar} />);
    const [liMonitor, liCabo] = screen.getAllByRole('listitem');
    await u.click(within(liMonitor!).getByRole('button', { name: 'Editar avaliação' }));
    expect(screen.getByRole('radio', { name: '5 estrelas' })).toBeChecked();
    await u.click(screen.getByRole('radio', { name: '4 estrelas' }));
    await u.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    expect(aoEditar).toHaveBeenCalledWith(AV1, { nota: 4, comentario: 'Excelente!' }, { pedidoId: PED });
    expect(screen.getByRole('status')).toHaveTextContent(/Avaliação atualizada para Monitor IPS 27/i);
    await u.click(within(liCabo!).getByRole('button', { name: 'Avaliar' }));
    await u.click(screen.getByRole('radio', { name: '5 estrelas' }));
    await u.click(screen.getByRole('button', { name: 'Publicar Avaliação' }));
    expect(aoCriar).toHaveBeenCalledWith(P2, { nota: 5, comentario: null }, { pedidoId: PED });
    expect(screen.getByRole('alert')).toHaveTextContent(/já avaliou este produto/i);
    await u.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    expect(aoEditar).toHaveBeenLastCalledWith(AV2, { nota: 5, comentario: null }, { pedidoId: PED });
  });
});
