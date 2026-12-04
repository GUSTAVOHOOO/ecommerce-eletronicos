import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { garantirEstadoPedidos } from '@/e2e/mocks/stub-pedidos.mjs';
import { aplicarCenario, manipularAvaliacoes, recalcularResumoProduto, tratarRota } from '@/e2e/mocks/stub-m3-avaliacoes.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1> & { pedidos?: Map<string, { usuarioId: string; pedido: { id: string; status: string; itens: { produtoId: string }[] } }> };
const P = FIXTURE_IDS.produtos, U = FIXTURE_IDS.usuarios, AGORA = Date.now();
const chamar = <T>(args: Parameters<typeof manipularAvaliacoes>[0]) => manipularAvaliacoes(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: AGORA + 60_000 }), { Authorization: `Bearer ${tok}` });
const pedido = (e: Estado, id: string, uid: string, status: string, pids: string[]) => (garantirEstadoPedidos(e), e.pedidos!.set(id, { usuarioId: uid, pedido: { id, status, itens: pids.map((produtoId) => ({ produtoId })) } }));

describe('stub-m3-avaliacoes', () => {
  it('bloqueia pedido nao entregue, produto fora do pedido e duplicata; grava em estado.avaliacoes', () => {
    const estado = criarEstadoInicialMarco1() as Estado, a = auth(estado, U.clienteA, 'a');
    pedido(estado, '80000000-0000-4000-8000-000000000001', U.clienteA, 'ENVIADO', [P.hubUsbC]);
    pedido(estado, '80000000-0000-4000-8000-000000000002', U.clienteA, 'ENTREGUE', [P.mouseOptico]);

    const naoEntregue = chamar<S['Problema']>({ metodo: 'POST', caminho: `/produtos/${P.hubUsbC}/avaliacoes`, headers: a, corpo: { nota: 5 }, estado, agoraMs: AGORA });
    const foraPedido = chamar<S['Problema']>({ metodo: 'POST', caminho: `/produtos/${P.tecladoMecanico}/avaliacoes`, headers: a, corpo: { nota: 4 }, estado, agoraMs: AGORA });
    const inexistente = chamar<S['Problema']>({ metodo: 'POST', caminho: '/produtos/40000000-0000-4000-8000-999999999999/avaliacoes', headers: a, corpo: { nota: 5 }, estado, agoraMs: AGORA });
    expect([naoEntregue?.status, naoEntregue?.corpo.codigo, foraPedido?.status, foraPedido?.corpo.codigo, inexistente?.status]).toEqual([403, 'AVALIACAO_NAO_PERMITIDA', 403, 'AVALIACAO_NAO_PERMITIDA', 404]);

    const criada = chamar<S['AvaliacaoClienteSaida']>({ metodo: 'POST', caminho: `/v1/produtos/${P.mouseOptico}/avaliacoes`, headers: a, corpo: { nota: 5, comentario: 'Preciso e leve.' }, estado, agoraMs: AGORA });
    expect([criada?.status, criada?.corpo.produtoId, criada?.corpo.produtoSlug, criada?.corpo.nota, criada?.corpo.oculta, criada?.corpo.motivoOcultacao]).toEqual([201, P.mouseOptico, estado.produtos.find((p) => p.id === P.mouseOptico)?.slug, 5, false, null]);
    expect(estado.avaliacoes.some((av) => av.id === criada?.corpo.id && av.produtoId === P.mouseOptico)).toBe(true);

    const dup = chamar<S['Problema']>({ metodo: 'POST', caminho: `/produtos/${P.mouseOptico}/avaliacoes`, headers: a, corpo: { nota: 3 }, estado, agoraMs: AGORA + 1000 });
    expect([dup?.status, dup?.corpo.codigo]).toEqual([409, 'AVALIACAO_JA_EXISTE']);
  });

  it('valida nota inteira 1..5, comentario ate 2000 caracteres e campos extras', () => {
    const estado = criarEstadoInicialMarco1() as Estado, a = auth(estado, U.clienteA, 'a');
    pedido(estado, '80000000-0000-4000-8000-000000000003', U.clienteA, 'ENTREGUE', [P.hubUsbC]);
    for (const corpo of [{ nota: 0 }, { nota: 6 }, { nota: 4.5 }, { nota: 5, comentario: 'x'.repeat(2001) }, { nota: 5, extra: true }]) {
      const r = chamar<S['Problema']>({ metodo: 'POST', caminho: `/produtos/${P.hubUsbC}/avaliacoes`, headers: a, corpo, estado, agoraMs: AGORA });
      expect([r?.status, r?.corpo.codigo]).toEqual([400, 'VALIDACAO_ENTRADA']);
    }
    const ok = chamar<S['AvaliacaoClienteSaida']>({ metodo: 'POST', caminho: `/produtos/${P.hubUsbC}/avaliacoes`, headers: a, corpo: { nota: 4, comentario: 'x'.repeat(2000) }, estado, agoraMs: AGORA });
    expect([ok?.status, ok?.corpo.comentario?.length]).toEqual([201, 2000]);
  });

  it('recalcula media, bloqueia edicao por outro cliente e exclui ocultas da media', () => {
    const estado = criarEstadoInicialMarco1() as Estado, a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b');
    pedido(estado, '80000000-0000-4000-8000-000000000004', U.clienteA, 'ENTREGUE', [P.hubUsbC]);
    pedido(estado, '80000000-0000-4000-8000-000000000005', U.clienteB, 'ENTREGUE', [P.hubUsbC]);
    const avA = chamar<S['AvaliacaoClienteSaida']>({ metodo: 'POST', caminho: `/produtos/${P.hubUsbC}/avaliacoes`, headers: a, corpo: { nota: 5, comentario: 'Excelente' }, estado, agoraMs: AGORA });
    const avB = chamar<S['AvaliacaoClienteSaida']>({ metodo: 'POST', caminho: `/produtos/${P.hubUsbC}/avaliacoes`, headers: b, corpo: { nota: 1, comentario: 'Ruim' }, estado, agoraMs: AGORA + 1000 });
    expect(recalcularResumoProduto(estado, P.hubUsbC)).toEqual({ notaMedia: 3, totalAvaliacoes: 2 });

    expect(chamar<S['Problema']>({ metodo: 'PATCH', caminho: `/avaliacoes/${avA?.corpo.id}`, headers: b, corpo: { nota: 1 }, estado, agoraMs: AGORA + 2000 })?.status).toBe(404);
    const edit = chamar<S['AvaliacaoClienteSaida']>({ metodo: 'PATCH', caminho: `/v1/avaliacoes/${avB?.corpo.id}`, headers: b, corpo: { nota: 3, comentario: 'Melhorou' }, estado, agoraMs: AGORA + 3000 });
    expect([edit?.status, edit?.corpo.nota, edit?.corpo.comentario]).toEqual([200, 3, 'Melhorou']);
    expect(recalcularResumoProduto(estado, P.hubUsbC)).toEqual({ notaMedia: 4, totalAvaliacoes: 2 });

    expect(aplicarCenario({ tipo: 'OUTRO_TIPO' }, estado)).toBeNull();
    const cen = aplicarCenario({ tipo: 'AVALIACAO_OCULTA', avaliacaoId: avB?.corpo.id, motivo: 'Linguagem ofensiva' }, estado);
    expect(cen).toMatchObject({ configurado: true, oculta: true, motivoOcultacao: 'Linguagem ofensiva', notaMedia: 5, totalAvaliacoes: 1 });
    aplicarCenario({ tipo: 'AVALIACAO_OCULTA', avaliacaoId: avA?.corpo.id, motivo: 'Spam' }, estado);
    expect(recalcularResumoProduto(estado, P.hubUsbC)).toEqual({ notaMedia: null, totalAvaliacoes: 0 });

    const minhasB = chamar<S['AvaliacoesClientePaginadasSaida']>({ metodo: 'GET', caminho: '/v1/avaliacoes/minhas', query: new URLSearchParams({ page: '1', size: '1' }), headers: b, estado, agoraMs: AGORA + 4000 });
    const item = minhasB?.corpo.itens[0];
    expect([minhasB?.status, minhasB?.corpo.size, minhasB?.corpo.itens.length, item?.id, item?.produtoSlug, item?.oculta, item?.motivoOcultacao]).toEqual([200, 1, 1, avB?.corpo.id, estado.produtos.find((p) => p.id === P.hubUsbC)?.slug, true, 'Linguagem ofensiva']);
  });

  it('exige papel CLIENTE e delega GET /produtos/{id}/avaliacoes em tratarRota', async () => {
    const estado = criarEstadoInicialMarco1() as Estado, a = auth(estado, U.clienteA, 'a'), op = auth(estado, U.operador, 'op');
    expect(chamar<S['Problema']>({ metodo: 'GET', caminho: '/avaliacoes/minhas', estado, agoraMs: AGORA })?.status).toBe(401);
    expect(chamar<S['Problema']>({ metodo: 'GET', caminho: '/avaliacoes/minhas', headers: op, estado, agoraMs: AGORA })?.status).toBe(403);
    expect(manipularAvaliacoes({ metodo: 'GET', caminho: `/produtos/${P.notebookPro}/avaliacoes`, headers: a, estado, agoraMs: AGORA })).toBeNull();

    const enviarJson = vi.fn(), enviarProblema = vi.fn();
    const base = { res: {}, estado, url: new URL('http://127.0.0.1/avaliacoes/minhas'), instance: '/avaliacoes/minhas', correlationId: 'cid-1', enviarJson, enviarProblema, lerCorpoJson: async () => ({ nota: 5 }) };
    expect(await tratarRota({ ...base, req: { headers: a }, metodo: 'GET', caminho: `/produtos/${P.notebookPro}/avaliacoes` })).toBe(false);
    expect(await tratarRota({ ...base, req: { headers: a }, metodo: 'GET', caminho: '/avaliacoes/minhas' })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 200, expect.objectContaining({ page: 1, size: 20 }), 'cid-1');
    expect(await tratarRota({ ...base, req: { headers: a }, metodo: 'POST', caminho: `/produtos/${P.hubUsbC}/avaliacoes`, lerCorpoJson: async () => { throw new Error('bad json'); } })).toBe(true);
    expect(enviarProblema).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 400, codigo: 'VALIDACAO_ENTRADA' }));
  });
});
