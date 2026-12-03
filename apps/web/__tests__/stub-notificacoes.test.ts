import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { abrirStreamSse } from '@/e2e/mocks/stub-pagamentos.mjs';
import { manipularNotificacoes, registrarNotificacao, tratarRota } from '@/e2e/mocks/stub-m3-notificacoes.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const U = FIXTURE_IDS.usuarios, P = FIXTURE_IDS.produtos, BASE_MS = Date.UTC(2026, 10, 30, 15, 0, 0);
const PEDIDO_ID = '80000000-0000-4000-8000-000000000001';
const OCORRENCIA_ID = '80000000-0000-4000-8000-000000000002';

const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: BASE_MS + 3600_000 }), { authorization: `Bearer ${tok}` });
const req = <T>(args: Parameters<typeof manipularNotificacoes>[0]) => manipularNotificacoes(args) as { status: number; corpo: T } | null;

const criarMockSse = (headers: Record<string, string>) => {
  const r = Object.assign(new EventEmitter(), { headers }), res = new EventEmitter(), chunks: string[] = [];
  const stream = Object.assign(res, { writableEnded: false, writeHead: () => {}, flushHeaders: () => {}, write: (c: string) => { chunks.push(c); }, end: () => { stream.writableEnded = true; res.emit('close'); } });
  return { req: r, res: stream, chunks };
};

describe('stub-m3-notificacoes', () => {
  it('isola notificacoes entre dois clientes e aceita qualquer papel autenticado (com e sem /v1)', () => {
    const estado = criarEstadoInicialMarco1();
    const a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b');
    const op = auth(estado, U.operador, 'op'), adm = auth(estado, U.admin, 'adm');
    const uAdmin = estado.usuarios.find((u) => u.id === U.admin);
    if (uAdmin) uAdmin.trocaSenhaObrigatoria = false;

    expect(req<S['Problema']>({ metodo: 'GET', caminho: '/notificacoes', estado, agoraMs: BASE_MS })?.status).toBe(401);
    registrarNotificacao(estado, [U.clienteA], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, statusNovo: 'PAGO', titulo: 'Pedido pago', texto: 'Cliente A' }, BASE_MS);
    registrarNotificacao(estado, [U.clienteB], { tipo: 'ESTORNO_CONCLUIDO', pedidoId: PEDIDO_ID, titulo: 'Estorno ok', texto: 'Cliente B' }, BASE_MS + 1000);
    registrarNotificacao(estado, [U.operador], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: PEDIDO_ID, statusNovo: 'PAGO', titulo: 'Novo pago', texto: 'Fila' }, BASE_MS + 2000);
    registrarNotificacao(estado, [U.admin], { tipo: 'OCORRENCIA_ABERTA', pedidoId: PEDIDO_ID, ocorrenciaId: OCORRENCIA_ID, produtoId: P.hubUsbC, titulo: 'Ocorrencia', texto: 'Avaria' }, BASE_MS + 3000);

    const la = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/v1/notificacoes', headers: a, estado, agoraMs: BASE_MS + 4000 });
    const lb = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/notificacoes', headers: b, estado, agoraMs: BASE_MS + 4000 });
    const lop = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/notificacoes', headers: op, estado, agoraMs: BASE_MS + 4000 });
    const ladm = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/notificacoes', headers: adm, estado, agoraMs: BASE_MS + 4000 });

    expect([la?.status, la?.corpo.total, la?.corpo.totalNaoLidas, la?.corpo.itens[0]?.texto]).toEqual([200, 1, 1, 'Cliente A']);
    expect([lb?.corpo.total, lb?.corpo.itens[0]?.texto, lb?.corpo.itens[0]?.tipo]).toEqual([1, 'Cliente B', 'ESTORNO_CONCLUIDO']);
    expect([lop?.corpo.itens[0]?.tipo, ladm?.corpo.itens[0]?.tipo, ladm?.corpo.itens[0]?.ocorrenciaId]).toEqual(['PEDIDO_PAGO', 'OCORRENCIA_ABERTA', OCORRENCIA_ID]);
  });

  it('ordena da mais recente para a mais antiga, pagina e filtra apenasNaoLidas', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a');
    const [n1] = registrarNotificacao(estado, [U.clienteA], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, titulo: 'Primeira', texto: 'T1' }, BASE_MS);
    const [n2] = registrarNotificacao(estado, [U.clienteA], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, titulo: 'Segunda', texto: 'T2' }, BASE_MS + 5000);
    const [n3] = registrarNotificacao(estado, [U.clienteA], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, titulo: 'Terceira', texto: 'T3' }, BASE_MS + 10_000);

    const p1 = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/notificacoes', query: new URLSearchParams('page=1&size=2'), headers: a, estado, agoraMs: BASE_MS + 12_000 });
    const p2 = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/v1/notificacoes?page=2&size=2', headers: a, estado, agoraMs: BASE_MS + 12_000 });
    expect(p1?.corpo.itens.map((i) => i.id)).toEqual([n3?.id, n2?.id]);
    expect([p1?.corpo.total, p1?.corpo.totalNaoLidas, p2?.corpo.itens.map((i) => i.id)]).toEqual([3, 3, [n1?.id]]);

    req({ metodo: 'PATCH', caminho: `/notificacoes/${n3?.id}/leitura`, headers: a, estado, agoraMs: BASE_MS + 15_000 });
    const naoLidas = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/notificacoes', query: new URLSearchParams('apenasNaoLidas=true'), headers: a, estado, agoraMs: BASE_MS + 16_000 });
    expect([naoLidas?.corpo.total, naoLidas?.corpo.totalNaoLidas, naoLidas?.corpo.itens.map((i) => i.id)]).toEqual([2, 2, [n2?.id, n1?.id]]);
    expect(req<S['Problema']>({ metodo: 'GET', caminho: '/notificacoes?size=51', headers: a, estado, agoraMs: BASE_MS })?.status).toBe(400);
  });

  it('marca uma (idempotente e 404 para outro usuario) e marca todas (204)', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b');
    const [nA1] = registrarNotificacao(estado, [U.clienteA], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, titulo: 'A1', texto: '1' }, BASE_MS);
    registrarNotificacao(estado, [U.clienteA], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, titulo: 'A2', texto: '2' }, BASE_MS + 1000);
    registrarNotificacao(estado, [U.clienteB], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, titulo: 'B1', texto: '3' }, BASE_MS + 2000);

    expect(req<S['Problema']>({ metodo: 'PATCH', caminho: `/v1/notificacoes/${nA1?.id}/leitura`, headers: b, estado, agoraMs: BASE_MS + 3000 })?.status).toBe(404);
    const l1 = req<S['NotificacaoSaida']>({ metodo: 'PATCH', caminho: `/v1/notificacoes/${nA1?.id}/leitura`, headers: a, estado, agoraMs: BASE_MS + 3000 });
    const l2 = req<S['NotificacaoSaida']>({ metodo: 'PATCH', caminho: `/notificacoes/${nA1?.id}/leitura`, headers: a, estado, agoraMs: BASE_MS + 9000 });
    expect([l1?.status, l1?.corpo.lidaEm, l2?.corpo.lidaEm]).toEqual([200, new Date(BASE_MS + 3000).toISOString(), l1?.corpo.lidaEm]);

    const todas = req<null>({ metodo: 'POST', caminho: '/v1/notificacoes/leitura-todas', headers: a, estado, agoraMs: BASE_MS + 10_000 });
    const aposA = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/notificacoes', headers: a, estado, agoraMs: BASE_MS + 11_000 });
    const aposB = req<S['NotificacoesPaginadasSaida']>({ metodo: 'GET', caminho: '/notificacoes', headers: b, estado, agoraMs: BASE_MS + 11_000 });
    expect([todas?.status, aposA?.corpo.totalNaoLidas, aposB?.corpo.totalNaoLidas]).toEqual([204, 0, 1]);
  });

  it('publica evento SSE com notificacaoId ao registrar e delega GET /notificacoes/stream', async () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b');
    const sseA = criarMockSse(a), sseB = criarMockSse(b);
    abrirStreamSse({ req: sseA.req, res: sseA.res, estado, agoraMs: BASE_MS });
    abrirStreamSse({ req: sseB.req, res: sseB.res, estado, agoraMs: BASE_MS });

    const [criada] = registrarNotificacao(estado, [U.clienteA], { tipo: 'STATUS_PEDIDO', pedidoId: PEDIDO_ID, numeroPedido: 100001, statusNovo: 'ENVIADO', titulo: 'Pedido enviado', texto: 'Em transporte' }, BASE_MS + 500);
    const payload = JSON.parse(sseA.chunks[1]?.split('data: ')[1] ?? '{}') as S['EventoSseSaida'];

    expect([payload.tipo, payload.notificacaoId, payload.pedidoId, payload.statusNovo, sseB.chunks.length]).toEqual(['PEDIDO_STATUS_ALTERADO', criada?.id, PEDIDO_ID, 'ENVIADO', 1]);
    expect(manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes/stream', headers: a, estado, agoraMs: BASE_MS })).toBeNull();
    expect(await tratarRota({ req: { headers: a }, res: {}, estado, metodo: 'GET', caminho: '/notificacoes/stream', url: new URL('http://127.0.0.1/notificacoes/stream'), instance: '/notificacoes/stream', correlationId: 'c1', enviarJson: () => {}, enviarProblema: () => {} })).toBe(false);
    sseA.req.emit('close'); sseB.req.emit('close');
  });
});
