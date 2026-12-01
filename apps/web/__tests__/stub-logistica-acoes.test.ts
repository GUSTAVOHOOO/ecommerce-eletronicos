import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularNotificacoes } from '@/e2e/mocks/stub-m3-notificacoes.mjs';
import { garantirEstadoLogistica } from '@/e2e/mocks/stub-m3-logistica.mjs';
import { manipularLogisticaAcoes, tratarRota } from '@/e2e/mocks/stub-m3-logistica-acoes.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const U = FIXTURE_IDS.usuarios, P = FIXTURE_IDS.produtos, AGORA_MS = Date.UTC(2026, 10, 30, 15, 0, 0);
const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const req = <T>(args: Parameters<typeof manipularLogisticaAcoes>[0]) => manipularLogisticaAcoes(args) as { status: number; corpo: T } | null;

function inserirPedido(estado: Estado, numero: number, status: S['StatusPedido'], usuarioId = U.clienteA) {
  garantirEstadoLogistica(estado);
  const id = `85000000-0000-4000-8000-${String(numero).padStart(12, '0')}`, criadoEm = new Date(AGORA_MS - 3600_000).toISOString();
  const pedido = {
    id, numero, status, formaPagamento: 'PIX', parcelas: 1, subtotalCentavos: 40000, descontoCupomCentavos: 0, cupomCodigo: null, freteCentavos: 0, freteGratis: true, totalCentavos: 40000, pesoTotalGramas: 640, regiaoFreteDigito: '0', prazoEntregaDiasUteis: 2,
    enderecoEntrega: { destinatario: 'Ana Oliveira', cep: '01310100', logradouro: 'Av. Paulista', numero: '1000', complemento: null, bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' },
    prazoPagamentoEm: criadoEm, pagoEm: status === 'AGUARDANDO_PAGAMENTO' ? null : criadoEm, enviadoEm: status === 'ENVIADO' || status === 'ENTREGUE' ? criadoEm : null, entregueEm: status === 'ENTREGUE' ? criadoEm : null, canceladoEm: status === 'CANCELADO' ? criadoEm : null, motivoCancelamento: null,
    transportadora: status === 'ENVIADO' || status === 'ENTREGUE' ? 'CORREIOS' : null, codigoRastreio: status === 'ENVIADO' || status === 'ENTREGUE' ? 'BR000111222' : null, criadoEm,
    itens: [{ id: `86000000-0000-4000-8000-${String(numero).padStart(12, '0')}`, produtoId: P.hubUsbC, produtoNome: 'Hub USB-C', produtoMarca: 'TechLab', quantidade: 2, precoUnitarioOriginalCentavos: 20000, precoUnitarioCentavos: 20000, promocaoId: null, descontoCupomCentavos: 0, totalCentavos: 40000, pesoUnitarioGramas: 320 }],
    historico: [{ id: `87000000-0000-4000-8000-${String(numero).padStart(12, '0')}`, statusAnterior: null, statusNovo: status, autorPapel: 'SISTEMA', observacao: 'Fixture', criadoEm }],
    pagamentos: [], estornos: [],
  };
  (estado as Estado & { pedidos: Map<string, unknown> }).pedidos.set(id, { usuarioId, clienteNome: 'Ana Oliveira', pedido });
  return id;
}

describe('stub-m3-logistica-acoes', () => {
  it('enforca RBAC estrito (401 sem token, 403 cliente/admin, 404 inexistente)', () => {
    const estado = criarEstadoInicialMarco1(), id = inserirPedido(estado, 200001, 'EM_SEPARACAO');
    const cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    const uAdmin = estado.usuarios.find((u) => u.id === U.admin); if (uAdmin) uAdmin.trocaSenhaObrigatoria = false;
    const adm = auth(estado, U.admin, 'adm');
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${id}/ocorrencias`, corpo: { tipo: 'AVARIA', descricao: 'Caixa amassada' }, estado, agoraMs: AGORA_MS })?.status).toBe(401);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${id}/ocorrencias`, headers: cli, corpo: { tipo: 'AVARIA', descricao: 'Caixa amassada' }, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('ACESSO_NEGADO');
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${id}/expedicao`, headers: adm, corpo: { transportadora: 'CORREIOS', codigoRastreio: 'BR12345' }, estado, agoraMs: AGORA_MS })?.status).toBe(403);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${id}/entrega`, headers: cli, estado, agoraMs: AGORA_MS })?.status).toBe(403);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: '/operacao/pedidos/00000000-0000-4000-8000-000000000099/entrega', headers: op, estado, agoraMs: AGORA_MS })?.status).toBe(404);
    expect(req({ metodo: 'GET', caminho: `/operacao/pedidos/${id}/entrega`, headers: op, estado, agoraMs: AGORA_MS })).toBeNull();
  });

  it('registra ocorrencia sem mudar status, valida entrada, limita a 1 aberta e notifica todos os admins ativos', () => {
    const estado = criarEstadoInicialMarco1(), op = auth(estado, U.operador, 'op');
    const admin2Id = '10000000-0000-4000-8000-000000000091', adminInatId = '10000000-0000-4000-8000-000000000092';
    const baseAdm = estado.usuarios.find((u) => u.id === U.admin)!;
    baseAdm.trocaSenhaObrigatoria = false;
    estado.usuarios.push({ ...baseAdm, id: admin2Id, email: 'admin2@loja.local', ativo: true }, { ...baseAdm, id: adminInatId, email: 'admin3@loja.local', ativo: false });
    const adm1 = auth(estado, U.admin, 'adm1'), adm2 = auth(estado, admin2Id, 'adm2');
    const idPago = inserirPedido(estado, 200010, 'PAGO'), idEnv = inserirPedido(estado, 200011, 'ENVIADO');

    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idPago}/ocorrencias`, headers: op, corpo: { tipo: 'OUTRO', descricao: 'Desc valida' }, estado, agoraMs: AGORA_MS })?.status).toBe(400);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idPago}/ocorrencias`, headers: op, corpo: { tipo: 'AVARIA', descricao: '   ' }, estado, agoraMs: AGORA_MS })?.status).toBe(400);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idPago}/ocorrencias`, headers: op, corpo: { tipo: 'AVARIA', descricao: 'Desc valida', extra: 1 }, estado, agoraMs: AGORA_MS })?.status).toBe(400);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idEnv}/ocorrencias`, headers: op, corpo: { tipo: 'AVARIA', descricao: 'Embalagem rasgada' }, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('TRANSICAO_INVALIDA');

    const oc = req<S['OcorrenciaSaida']>({ metodo: 'POST', caminho: `/v1/operacao/pedidos/${idPago}/ocorrencias`, headers: op, corpo: { tipo: 'ESTOQUE_DIVERGENTE', descricao: '  Falta 1 unidade na prateleira  ' }, estado, agoraMs: AGORA_MS });
    expect([oc?.status, oc?.corpo.status, oc?.corpo.tipo, oc?.corpo.descricao, oc?.corpo.abertaPorId]).toEqual([201, 'ABERTA', 'ESTOQUE_DIVERGENTE', 'Falta 1 unidade na prateleira', U.operador]);
    const ped = (estado as Estado & { pedidos: Map<string, { pedido: S['PedidoDetalheSaida'] }> }).pedidos.get(idPago)!.pedido;
    expect([ped.status, ped.historico.length]).toEqual(['PAGO', 1]);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idPago}/ocorrencias`, headers: op, corpo: { tipo: 'ENDERECO_INVALIDO', descricao: 'Numero ausente' }, estado, agoraMs: AGORA_MS + 1000 })?.corpo.codigo).toBe('OCORRENCIA_JA_ABERTA');

    const n1 = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: adm1, estado, agoraMs: AGORA_MS + 2000 }) as { corpo: S['NotificacoesPaginadasSaida'] };
    const n2 = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: adm2, estado, agoraMs: AGORA_MS + 2000 }) as { corpo: S['NotificacoesPaginadasSaida'] };
    expect([n1.corpo.total, n1.corpo.itens[0]?.tipo, n1.corpo.itens[0]?.ocorrenciaId, n2.corpo.total]).toEqual([1, 'OCORRENCIA_ABERTA', oc?.corpo.id, 1]);
    expect((estado as Estado & { notificacoes: Array<{ usuarioId: string }> }).notificacoes.some((x) => x.usuarioId === adminInatId)).toBe(false);
  });

  it('expede pedido de EM_SEPARACAO com lista fixa, bloqueia ocorrencia/cancelado e mantem rastreio imutavel (D-62)', () => {
    const estado = criarEstadoInicialMarco1(), op = auth(estado, U.operador, 'op'), cli = auth(estado, U.clienteA, 'cli');
    const idOk = inserirPedido(estado, 200020, 'EM_SEPARACAO'), idOc = inserirPedido(estado, 200021, 'EM_SEPARACAO'), idCanc = inserirPedido(estado, 200022, 'CANCELADO');
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOk}/expedicao`, headers: op, corpo: { transportadora: 'FEDEX', codigoRastreio: 'BR12345' }, estado, agoraMs: AGORA_MS })?.status).toBe(400);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOk}/expedicao`, headers: op, corpo: { transportadora: 'JADLOG', codigoRastreio: '12' }, estado, agoraMs: AGORA_MS })?.status).toBe(400);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idCanc}/expedicao`, headers: op, corpo: { transportadora: 'LOGGI', codigoRastreio: 'LG999888' }, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('TRANSICAO_INVALIDA');

    req<S['OcorrenciaSaida']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOc}/ocorrencias`, headers: op, corpo: { tipo: 'AVARIA', descricao: 'Produto com tela trincada' }, estado, agoraMs: AGORA_MS });
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOc}/expedicao`, headers: op, corpo: { transportadora: 'CORREIOS', codigoRastreio: 'BR111222' }, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('PEDIDO_COM_OCORRENCIA_ABERTA');

    const exp = req<S['PedidoOperacaoDetalheSaida']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOk}/expedicao`, headers: op, corpo: { transportadora: 'ENTREGA_PROPRIA', codigoRastreio: '  EP-2026-01  ' }, estado, agoraMs: AGORA_MS });
    expect([exp?.status, exp?.corpo.status, exp?.corpo.transportadora, exp?.corpo.codigoRastreio, exp?.corpo.enviadoEm]).toEqual([200, 'ENVIADO', 'ENTREGA_PROPRIA', 'EP-2026-01', new Date(AGORA_MS).toISOString()]);
    expect(exp?.corpo.historico.at(-1)).toMatchObject({ statusAnterior: 'EM_SEPARACAO', statusNovo: 'ENVIADO', autorPapel: 'OPERADOR_LOGISTICO' });

    // Rastreio imutavel (D-62): nova expedicao devolve 409 sem sobrescrever
    const exp2 = req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idOk}/expedicao`, headers: op, corpo: { transportadora: 'CORREIOS', codigoRastreio: 'OUTRO999' }, estado, agoraMs: AGORA_MS + 1000 });
    const ped = (estado as Estado & { pedidos: Map<string, { pedido: S['PedidoDetalheSaida'] }> }).pedidos.get(idOk)!.pedido;
    expect([exp2?.status, exp2?.corpo.codigo, ped.transportadora, ped.codigoRastreio]).toEqual([409, 'TRANSICAO_INVALIDA', 'ENTREGA_PROPRIA', 'EP-2026-01']);

    const notifs = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: cli, estado, agoraMs: AGORA_MS + 2000 }) as { corpo: S['NotificacoesPaginadasSaida'] };
    expect([notifs.corpo.total, notifs.corpo.itens[0]?.tipo]).toEqual([1, 'STATUS_PEDIDO']);
    expect(notifs.corpo.itens[0]?.texto).toContain('EP-2026-01');
  });

  it('confirma entrega com idempotencia entre dois operadores e integra tratarRota', async () => {
    const estado = criarEstadoInicialMarco1(), op2Id = '10000000-0000-4000-8000-000000000093';
    const baseOp = estado.usuarios.find((u) => u.id === U.operador)!;
    estado.usuarios.push({ ...baseOp, id: op2Id, nome: 'Operador Dois', email: 'op2@loja.local' });
    const op1 = auth(estado, U.operador, 'op1'), op2 = auth(estado, op2Id, 'op2'), cli = auth(estado, U.clienteA, 'cli');
    const idEnv = inserirPedido(estado, 200030, 'ENVIADO'), idSep = inserirPedido(estado, 200031, 'EM_SEPARACAO');

    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idSep}/entrega`, headers: op1, estado, agoraMs: AGORA_MS })?.corpo.codigo).toBe('TRANSICAO_INVALIDA');
    const ent1 = req<S['PedidoOperacaoDetalheSaida']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idEnv}/entrega`, headers: op1, estado, agoraMs: AGORA_MS });
    const ent2 = req<S['PedidoOperacaoDetalheSaida']>({ metodo: 'POST', caminho: `/operacao/pedidos/${idEnv}/entrega`, headers: op2, estado, agoraMs: AGORA_MS + 5000 });
    const notifs = manipularNotificacoes({ metodo: 'GET', caminho: '/notificacoes', headers: cli, estado, agoraMs: AGORA_MS + 6000 }) as { corpo: S['NotificacoesPaginadasSaida'] };
    expect([ent1?.status, ent1?.corpo.status, ent1?.corpo.entregueEm, ent2?.status, ent2?.corpo.entregueEm, ent2?.corpo.historico.length, notifs.corpo.total]).toEqual([200, 'ENTREGUE', new Date(AGORA_MS).toISOString(), 200, new Date(AGORA_MS).toISOString(), 2, 1]);

    const enviarJson = vi.fn(), enviarProblema = vi.fn(), lerCorpoJson = vi.fn();
    const base = { req: { headers: op1 }, res: {}, estado, instance: '/operacao/pedidos', correlationId: 'cid-2', enviarJson, enviarProblema, lerCorpoJson };
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/operacao/pedidos/${idSep}/separacao` })).toBe(false);
    expect(lerCorpoJson).not.toHaveBeenCalled();
    lerCorpoJson.mockRejectedValueOnce(new SyntaxError('JSON malformado'));
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/operacao/pedidos/${idSep}/ocorrencias` })).toBe(true);
    expect(enviarProblema).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 400, codigo: 'VALIDACAO_ENTRADA', correlationId: 'cid-2' }));
    lerCorpoJson.mockResolvedValueOnce({ tipo: 'AVARIA', descricao: 'Produto avariado na caixa' });
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/v1/operacao/pedidos/${idSep}/ocorrencias` })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 201, expect.objectContaining({ tipo: 'AVARIA', status: 'ABERTA' }), 'cid-2');
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/operacao/pedidos/${idEnv}/entrega` })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 200, expect.objectContaining({ status: 'ENTREGUE' }), 'cid-2');
  });
});
