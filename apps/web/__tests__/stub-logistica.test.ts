import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularNotificacoes } from '@/e2e/mocks/stub-m3-notificacoes.mjs';
import { aplicarCenario, diasUteisEntre, garantirEstadoLogistica, manipularLogistica, tratarRota } from '@/e2e/mocks/stub-m3-logistica.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const U = FIXTURE_IDS.usuarios, P = FIXTURE_IDS.produtos, AGORA_MS = Date.UTC(2026, 10, 30, 15, 0, 0);
const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const req = <T>(args: Parameters<typeof manipularLogistica>[0]) => manipularLogistica(args) as { status: number; corpo: T } | null;

function inserirPedido(estado: Estado, numero: number, status: S['StatusPedido'], pagoEm: string | null, usuarioId = U.clienteA) {
  garantirEstadoLogistica(estado);
  const id = `80000000-0000-4000-8000-${String(numero).padStart(12, '0')}`, criadoEm = pagoEm ?? new Date(AGORA_MS - 3600_000).toISOString();
  const pedido = {
    id, numero, status, formaPagamento: 'PIX', parcelas: 1, subtotalCentavos: 40000, descontoCupomCentavos: 0, cupomCodigo: null, freteCentavos: 0, freteGratis: true, totalCentavos: 40000, pesoTotalGramas: 640, regiaoFreteDigito: '0', prazoEntregaDiasUteis: 2,
    enderecoEntrega: { destinatario: 'Ana Oliveira', cep: '01310100', logradouro: 'Av. Paulista', numero: '1000', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' },
    prazoPagamentoEm: criadoEm, pagoEm, enviadoEm: status === 'ENVIADO' ? criadoEm : null, entregueEm: null, canceladoEm: null, motivoCancelamento: null, transportadora: status === 'ENVIADO' ? 'CORREIOS' : null, codigoRastreio: status === 'ENVIADO' ? 'BR123' : null, criadoEm,
    itens: [{ id: `81000000-0000-4000-8000-${String(numero).padStart(12, '0')}`, produtoId: P.hubUsbC, produtoNome: 'Hub USB-C', produtoMarca: 'TechLab', quantidade: 2, precoUnitarioOriginalCentavos: 20000, precoUnitarioCentavos: 20000, promocaoId: null, descontoCupomCentavos: 0, totalCentavos: 40000, pesoUnitarioGramas: 320 }],
    historico: [{ id: `82000000-0000-4000-8000-${String(numero).padStart(12, '0')}`, statusAnterior: null, statusNovo: status, autorPapel: 'SISTEMA', observacao: 'Fixture', criadoEm }],
    pagamentos: [], estornos: [],
  };
  (estado as Estado & { pedidos: Map<string, unknown> }).pedidos.set(id, { usuarioId, clienteNome: 'Ana Oliveira', pedido });
  return id;
}

function inserirOcorrencia(estado: Estado, pedidoId: string, numeroPedido: number, status: S['StatusOcorrencia'] = 'ABERTA') {
  garantirEstadoLogistica(estado);
  const oc: S['OcorrenciaSaida'] = { id: `83000000-0000-4000-8000-${String(numeroPedido).padStart(12, '0')}`, pedidoId, numeroPedido, tipo: 'AVARIA', descricao: 'Embalagem danificada', status, abertaPorId: U.operador, abertaPorNome: 'Carlos Operador', resolucao: null, observacaoResolucao: null, resolvidaPorId: null, resolvidaPorNome: null, resolvidaEm: null, criadoEm: new Date(AGORA_MS - 60_000).toISOString() };
  (estado as Estado & { ocorrencias: S['OcorrenciaSaida'][] }).ocorrencias.push(oc);
  return oc;
}

describe('stub-m3-logistica', () => {
  it('enforca RBAC estrito (401 sem token, 403 cliente/admin/troca obrigatoria, 200 operador)', () => {
    const estado = criarEstadoInicialMarco1(), id = inserirPedido(estado, 100001, 'PAGO', '2026-11-30T13:00:00.000Z');
    const cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    const uAdmin = estado.usuarios.find((u) => u.id === U.admin); if (uAdmin) uAdmin.trocaSenhaObrigatoria = false;
    const adm = auth(estado, U.admin, 'adm');
    expect(req<S['Problema']>({ metodo: 'GET', caminho: '/operacao/pedidos', estado, agoraMs: AGORA_MS })?.status).toBe(401);
    expect(req<S['Problema']>({ metodo: 'GET', caminho: '/operacao/pedidos', headers: cli, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('ACESSO_NEGADO');
    expect(req<S['Problema']>({ metodo: 'GET', caminho: `/operacao/pedidos/${id}`, headers: adm, estado, agoraMs: AGORA_MS })?.status).toBe(403);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${id}/separacao`, headers: cli, estado, agoraMs: AGORA_MS })?.status).toBe(403);
    expect(req<S['PedidosOperacaoPaginadosSaida']>({ metodo: 'GET', caminho: '/v1/operacao/pedidos', headers: op, estado, agoraMs: AGORA_MS })?.status).toBe(200);
  });

  it('calcula diasUteisEntre em America/Sao_Paulo sem fim de semana e respeitando virada UTC vs SP', () => {
    expect(diasUteisEntre('2026-11-20T15:00:00.000Z', Date.parse('2026-11-22T18:00:00.000Z'))).toBe(0);
    expect(diasUteisEntre('2026-11-20T15:00:00.000Z', Date.parse('2026-11-23T15:00:00.000Z'))).toBe(1);
    expect(diasUteisEntre('2026-11-20T15:00:00.000Z', Date.parse('2026-11-24T15:00:00.000Z'))).toBe(2);
    expect(diasUteisEntre('2026-11-20T15:00:00.000Z', Date.parse('2026-11-25T15:00:00.000Z'))).toBe(3);
    // 2026-11-24T01:30Z = seg 22:30 SP (ter UTC) -> qui 01:00 SP: 3 dias uteis em SP (seriam 2 em UTC)
    expect(diasUteisEntre('2026-11-24T01:30:00.000Z', Date.parse('2026-11-26T04:00:00.000Z'))).toBe(3);
    // seg 12:00 SP -> qua 22:00 SP (qui 01:00 UTC): 2 dias uteis em SP (seriam 3 em UTC)
    expect(diasUteisEntre('2026-11-23T15:00:00.000Z', Date.parse('2026-11-26T01:00:00.000Z'))).toBe(2);
  });

  it('ordena fila FIFO (PAGO e EM_SEPARACAO), aplica filtros/paginacao e cenario PEDIDO_ATRASADO', () => {
    const estado = criarEstadoInicialMarco1(), op = auth(estado, U.operador, 'op');
    inserirPedido(estado, 100001, 'AGUARDANDO_PAGAMENTO', null);
    const idNovo = inserirPedido(estado, 100002, 'PAGO', '2026-11-30T14:00:00.000Z');
    const idAntigo = inserirPedido(estado, 100003, 'PAGO', '2026-11-27T15:00:00.000Z');
    const idSep = inserirPedido(estado, 100004, 'EM_SEPARACAO', '2026-11-26T15:00:00.000Z');
    const idEnv = inserirPedido(estado, 100005, 'ENVIADO', '2026-11-20T15:00:00.000Z');
    inserirOcorrencia(estado, idNovo, 100002, 'ABERTA');

    expect(aplicarCenario({ tipo: 'OUTRO' }, estado, AGORA_MS)).toBeNull();
    expect(aplicarCenario({ tipo: 'PEDIDO_ATRASADO', pedidoId: '00000000-0000-4000-8000-000000000000', diasUteis: 3 }, estado, AGORA_MS)?.status).toBe(404);
    expect(aplicarCenario({ tipo: 'PEDIDO_ATRASADO', pedidoId: idAntigo, diasUteis: 3 }, estado, AGORA_MS)?.configurado).toBe(true);

    const fila = req<S['PedidosOperacaoPaginadosSaida']>({ metodo: 'GET', caminho: '/operacao/pedidos', headers: op, estado, agoraMs: AGORA_MS });
    expect(fila?.corpo.itens.map((i) => [i.id, i.atrasado, i.temOcorrenciaAberta])).toEqual([[idAntigo, true, false], [idSep, false, false], [idNovo, false, true]]);
    expect([fila?.corpo.itens[0]?.itens[0]?.nomeProduto, fila?.corpo.itens[0]?.cidade, fila?.corpo.itens[0]?.uf, fila?.corpo.itens[0]?.cep]).toEqual(['Hub USB-C', 'S\u00E3o Paulo', 'SP', '01310100']);
    expect([fila?.corpo.total, fila?.corpo.itens[0]?.totalItens]).toEqual([3, 2]);
    expect(req<S['PedidosOperacaoPaginadosSaida']>({ metodo: 'GET', caminho: '/operacao/pedidos?atrasado=true', headers: op, estado, agoraMs: AGORA_MS })?.corpo.itens.map((i) => i.id)).toEqual([idAntigo]);
    expect(req<S['PedidosOperacaoPaginadosSaida']>({ metodo: 'GET', caminho: '/operacao/pedidos?ocorrenciaAberta=true', headers: op, estado, agoraMs: AGORA_MS })?.corpo.itens.map((i) => i.id)).toEqual([idNovo]);
    expect(req<S['PedidosOperacaoPaginadosSaida']>({ metodo: 'GET', caminho: '/operacao/pedidos?status=ENVIADO', headers: op, estado, agoraMs: AGORA_MS })?.corpo.itens.map((i) => [i.id, i.atrasado])).toEqual([[idEnv, false]]);
    expect(req<S['PedidosOperacaoPaginadosSaida']>({ metodo: 'GET', caminho: '/operacao/pedidos?page=2&size=2', headers: op, estado, agoraMs: AGORA_MS })?.corpo.itens.map((i) => i.id)).toEqual([idNovo]);
    expect(req<S['Problema']>({ metodo: 'GET', caminho: '/operacao/pedidos?status=INVALIDO', headers: op, estado, agoraMs: AGORA_MS })?.status).toBe(400);
  });

  it('detalha pedido, inicia separacao (notificando cliente), bloqueia corrida (409) e ocorrencia aberta (409)', async () => {
    const estado = criarEstadoInicialMarco1(), op1 = auth(estado, U.operador, 'op1'), op2 = auth(estado, U.operador, 'op2'), cli = auth(estado, U.clienteA, 'cli');
    const idOk = inserirPedido(estado, 100010, 'PAGO', '2026-11-30T13:00:00.000Z');
    const idOc = inserirPedido(estado, 100011, 'PAGO', '2026-11-30T13:10:00.000Z');
    const idCanc = inserirPedido(estado, 100012, 'CANCELADO', '2026-11-30T13:20:00.000Z');
    const oc = inserirOcorrencia(estado, idOc, 100011, 'ABERTA');

    expect(req<S['Problema']>({ metodo: 'GET', caminho: '/operacao/pedidos/00000000-0000-4000-8000-000000000099', headers: op1, estado, agoraMs: AGORA_MS })?.status).toBe(404);
    const detOc = req<S['PedidoOperacaoDetalheSaida']>({ metodo: 'GET', caminho: `/operacao/pedidos/${idOc}`, headers: op1, estado, agoraMs: AGORA_MS });
    expect([detOc?.status, detOc?.corpo.ocorrencias.length, detOc?.corpo.ocorrencias[0]?.tipo]).toEqual([200, 1, 'AVARIA']);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOc}/separacao`, headers: op1, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('PEDIDO_COM_OCORRENCIA_ABERTA');
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idCanc}/separacao`, headers: op1, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('TRANSICAO_INVALIDA');

    const sep1 = req<S['PedidoOperacaoDetalheSaida']>({ metodo: 'POST', caminho: `/v1/operacao/pedidos/${idOk}/separacao`, headers: op1, estado, agoraMs: AGORA_MS });
    const hist = sep1?.corpo.historico.at(-1);
    expect([sep1?.status, sep1?.corpo.status, hist?.statusAnterior, hist?.statusNovo, hist?.autorPapel]).toEqual([200, 'EM_SEPARACAO', 'PAGO', 'EM_SEPARACAO', 'OPERADOR_LOGISTICO']);

    // Corrida entre dois operadores: segunda chamada 409 sem duplicar notificacao
    const sep2 = req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOk}/separacao`, headers: op2, estado, agoraMs: AGORA_MS + 1000 });
    const notifs = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: cli, estado, agoraMs: AGORA_MS + 2000 }) as { corpo: S['NotificacoesPaginadasSaida'] };
    expect([sep2?.status, sep2?.corpo.codigo, notifs.corpo.total, notifs.corpo.itens[0]?.pedidoId]).toEqual([409, 'TRANSICAO_INVALIDA', 1, idOk]);
    expect((estado as Estado & { eventosSse: Array<{ evento: S['EventoSseSaida'] }> }).eventosSse.at(-1)?.evento).toMatchObject({ tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: idOk, statusNovo: 'EM_SEPARACAO' });

    oc.status = 'RESOLVIDA';
    expect(req<S['PedidoOperacaoDetalheSaida']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOc}/separacao`, headers: op1, estado, agoraMs: AGORA_MS + 3000 })?.status).toBe(200);
    const enviarJson = vi.fn(), enviarProblema = vi.fn();
    const base = { req: { headers: op1 }, res: {}, estado, url: new URL('http://127.0.0.1/operacao/pedidos'), instance: '/operacao/pedidos', correlationId: 'cid-1', enviarJson, enviarProblema };
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/operacao/pedidos/${idOc}/ocorrencias` })).toBe(false);
    expect(await tratarRota({ ...base, metodo: 'GET', caminho: '/operacao/pedidos' })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 200, expect.objectContaining({ total: 2 }), 'cid-1');
  });
});
