import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { aplicarCenario, manipularContaLgpd, tratarRota } from '@/e2e/mocks/stub-m4-lgpd.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1> & {
  pedidos?: Map<string, { usuarioId: string; clienteNome: string; pedido: Record<string, unknown> }>;
  carrinhosCliente?: Map<string, { id: string; itens: unknown[] }>;
  listasDesejos?: Map<string, Array<{ id: string; produtoId: string; adicionadoEm: string }>>;
  notificacoes?: Array<{ usuarioId: string; ordem: number; notificacao: Record<string, unknown> }>;
  exportacoesDados?: Map<string, { id: string; criadoEm: string; criadoEmMs: number; dados: Record<string, unknown> }>;
};
const U = FIXTURE_IDS.usuarios, P = FIXTURE_IDS.produtos, AGORA = Date.UTC(2026, 11, 1, 12, 0, 0), HORA = 3_600_000;
const CHAVES_PROIBIDAS = ['senha', 'senhaAtual', 'senhaHash', 'hash', 'senhaTemporaria', 'accessToken', 'refreshToken', 'token', 'tokens'];
const req = <T>(args: Parameters<typeof manipularContaLgpd>[0]) => manipularContaLgpd(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string, o?: { expiraEmMs?: number; revogada?: boolean }) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: o?.revogada ?? false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: o?.expiraEmMs ?? Math.max(AGORA, Date.now()) + 100 * HORA }), { authorization: `Bearer ${tok}` });
const coletarChaves = (v: unknown, acc = new Set<string>()): Set<string> => (Array.isArray(v) ? v.forEach((x) => coletarChaves(x, acc)) : v && typeof v === 'object' ? Object.entries(v).forEach(([k, val]) => { acc.add(k); coletarChaves(val, acc); }) : undefined, acc);
const criarPedido = (id: string, numero: number, status: string) => ({ id, numero, status, formaPagamento: 'PIX', totalCentavos: 449900, itens: [{ produtoId: P.notebookPro, quantidade: 2 }], enderecoEntrega: { cep: '01310100', logradouro: 'Av. Paulista', numero: '1000', cidade: 'São Paulo', uf: 'SP' }, prazoPagamentoEm: '2026-11-20T12:30:00.000Z', criadoEm: '2026-11-20T12:00:00.000Z' });
const popularEstado = (e: Estado) => {
  e.pedidos = new Map([['80000000-0000-4000-8000-000000000001', { usuarioId: U.clienteA, clienteNome: 'Ana Oliveira', pedido: criarPedido('80000000-0000-4000-8000-000000000001', 1001, 'ENTREGUE') }], ['80000000-0000-4000-8000-000000000002', { usuarioId: U.clienteB, clienteNome: 'Bruno Santos', pedido: criarPedido('80000000-0000-4000-8000-000000000002', 1002, 'PAGO') }]]);
  e.carrinhosCliente = new Map([[U.clienteA, { id: 'c-a', itens: [{ produtoId: P.notebookPro, quantidade: 1 }] }], [U.clienteB, { id: 'c-b', itens: [] }]]);
  e.listasDesejos = new Map([[U.clienteA, [{ id: '81000000-0000-4000-8000-000000000001', produtoId: P.foneAnc, adicionadoEm: '2026-11-25T10:00:00.000Z' }]], [U.clienteB, [{ id: '81000000-0000-4000-8000-000000000002', produtoId: P.mouseOptico, adicionadoEm: '2026-11-25T11:00:00.000Z' }]]]);
  e.notificacoes = [{ usuarioId: U.clienteA, ordem: 1, notificacao: { id: 'n-a', titulo: 'A' } }, { usuarioId: U.clienteB, ordem: 2, notificacao: { id: 'n-b', titulo: 'B' } }];
};

describe('stub-m4-lgpd', () => {
  it('enforca autenticacao, sessao, troca obrigatoria e RBAC exclusivo de CLIENTE (401/403)', () => {
    const e = criarEstadoInicialMarco1(AGORA) as Estado;
    const admTr = auth(e, U.admin, 'adm-tr'), op = auth(e, U.operador, 'op'), exp = auth(e, U.clienteA, 'exp', { expiraEmMs: AGORA - 1 }), rev = auth(e, U.clienteA, 'rev', { revogada: true }), inat = auth(e, U.clienteB, 'inat');
    const uB = e.usuarios.find((u) => u.id === U.clienteB); if (uB) uB.ativo = false;
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: {}, corpo: { senhaAtual: 'x' }, estado: e, agoraMs: AGORA })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: exp, corpo: { senhaAtual: 'x' }, estado: e, agoraMs: AGORA })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exclusao', headers: rev, corpo: { senhaAtual: 'x', confirmacao: true }, estado: e, agoraMs: AGORA })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: inat, corpo: { senhaAtual: 'x' }, estado: e, agoraMs: AGORA })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: admTr, corpo: { senhaAtual: 'x' }, estado: e, agoraMs: AGORA })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exclusao', headers: op, corpo: { senhaAtual: 'x', confirmacao: true }, estado: e, agoraMs: AGORA })?.corpo.codigo,
    ]).toEqual([401, 'NAO_AUTENTICADO', 'SESSAO_REVOGADA', 'NAO_AUTENTICADO', 'TROCA_SENHA_OBRIGATORIA', 'ACESSO_NEGADO']);
    const uAdm = e.usuarios.find((u) => u.id === U.admin); if (uAdm) uAdm.trocaSenhaObrigatoria = false;
    expect(req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: admTr, corpo: { senhaAtual: 'x' }, estado: e, agoraMs: AGORA })?.corpo.codigo).toBe('ACESSO_NEGADO');
  });

  it('exporta dados do Cliente sem credenciais/tokens e respeita janela de 24 h mantendo apenas a mais recente', () => {
    const e = criarEstadoInicialMarco1(AGORA) as Estado; popularEstado(e);
    const cli = auth(e, U.clienteA, 'tok-exp-a');
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: '/v1/conta/exportacao', headers: cli, corpo: {}, estado: e, agoraMs: AGORA })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: cli, corpo: { senhaAtual: 'ClienteADev2026!', extra: 1 }, estado: e, agoraMs: AGORA })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: cli, corpo: { senhaAtual: 'Errada123!' }, estado: e, agoraMs: AGORA })?.corpo.codigo,
    ]).toEqual([400, 400, 'CREDENCIAIS_INVALIDAS']);
    const r1 = req<S['ExportacaoDadosSaida']>({ metodo: 'POST', caminho: '/v1/conta/exportacao', headers: cli, corpo: { senhaAtual: 'ClienteADev2026!' }, estado: e, agoraMs: AGORA });
    const chaves = coletarChaves(r1?.corpo), json = JSON.stringify(r1?.corpo);
    expect([r1?.status, r1?.corpo.reutilizada, r1?.corpo.dados.conta.id, r1?.corpo.dados.enderecos.length, r1?.corpo.dados.pedidos.length, r1?.corpo.dados.avaliacoes.length, r1?.corpo.dados.listaDesejos.length]).toEqual([200, false, U.clienteA, 2, 1, 2, 1]);
    expect([CHAVES_PROIBIDAS.some((k) => chaves.has(k)), chaves.has('trocaSenhaObrigatoria'), json.includes('ClienteADev2026!'), json.includes('tok-exp-a')]).toEqual([false, true, false, false]);
    const r2 = req<S['ExportacaoDadosSaida']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: cli, corpo: { senhaAtual: 'ClienteADev2026!' }, estado: e, agoraMs: AGORA + HORA });
    expect([r2?.status, r2?.corpo.reutilizada, r2?.corpo.id === r1?.corpo.id, r2?.corpo.criadoEm === r1?.corpo.criadoEm, e.exportacoesDados?.size]).toEqual([200, true, true, true, 1]);
    expect([aplicarCenario({ tipo: 'OUTRO' }, e, AGORA), aplicarCenario({ tipo: 'EXPORTACAO_EXPIRADA', horasAtras: -1 }, e, AGORA)?.status, aplicarCenario({ tipo: 'EXPORTACAO_EXPIRADA', usuarioId: U.clienteB }, e, AGORA)?.status, aplicarCenario({ tipo: 'EXPORTACAO_EXPIRADA', usuarioId: U.clienteA }, e, AGORA + 2 * HORA)?.configurado]).toEqual([null, 400, 404, true]);
    const r3 = req<S['ExportacaoDadosSaida']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: cli, corpo: { senhaAtual: 'ClienteADev2026!' }, estado: e, agoraMs: AGORA + 2 * HORA });
    expect([r3?.status, r3?.corpo.reutilizada, r3?.corpo.id !== r1?.corpo.id, e.exportacoesDados?.size]).toEqual([200, false, true, 1]);
  });

  it('bloqueia exclusao com pedido ativo (409), valida senha (401) e anonimiza/limpa conta mantendo pedidos (204)', () => {
    const e = criarEstadoInicialMarco1(AGORA) as Estado; popularEstado(e);
    const cli1 = auth(e, U.clienteA, 'tok-a1'); auth(e, U.clienteA, 'tok-a2');
    const pedAtivoId = '80000000-0000-4000-8000-000000000099';
    e.pedidos?.set(pedAtivoId, { usuarioId: U.clienteA, clienteNome: 'Ana Oliveira', pedido: criarPedido(pedAtivoId, 1099, 'EM_SEPARACAO') });
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exclusao', headers: cli1, corpo: { senhaAtual: 'ClienteADev2026!', confirmacao: false }, estado: e, agoraMs: AGORA })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exclusao', headers: cli1, corpo: { senhaAtual: 'ClienteADev2026!', confirmacao: true, extra: 1 }, estado: e, agoraMs: AGORA })?.status,
    ]).toEqual([400, 400]);
    const bloq = req<S['ProblemaPedidosNaoFinalizados']>({ metodo: 'POST', caminho: '/v1/conta/exclusao', headers: cli1, corpo: { senhaAtual: 'ClienteADev2026!', confirmacao: true }, estado: e, agoraMs: AGORA });
    expect([bloq?.status, bloq?.corpo.codigo, bloq?.corpo.pedidosPendentes]).toEqual([409, 'PEDIDOS_NAO_FINALIZADOS', [{ id: pedAtivoId, numero: 1099, status: 'EM_SEPARACAO' }]]);
    const pedReg = e.pedidos?.get(pedAtivoId); if (pedReg) pedReg.pedido.status = 'CANCELADO';
    req({ metodo: 'POST', caminho: '/conta/exportacao', headers: cli1, corpo: { senhaAtual: 'ClienteADev2026!' }, estado: e, agoraMs: AGORA });
    expect(req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exclusao', headers: cli1, corpo: { senhaAtual: 'Errada123!', confirmacao: true }, estado: e, agoraMs: AGORA })?.corpo.codigo).toBe('CREDENCIAIS_INVALIDAS');
    const ok = req<null>({ metodo: 'POST', caminho: '/conta/exclusao', headers: cli1, corpo: { senhaAtual: 'ClienteADev2026!', confirmacao: true }, estado: e, agoraMs: AGORA });
    const uA = e.usuarios.find((u) => u.id === U.clienteA);
    expect([ok?.status, ok?.corpo, uA?.ativo, uA?.cpf, uA?.telefone, uA?.consentimentoMarketing, uA?.email === 'cliente.a@loja-eletronicos.local']).toEqual([204, null, false, null, null, false, false]);
    expect([e.enderecos.some((x) => x.usuarioId === U.clienteA), e.enderecos.some((x) => x.usuarioId === U.clienteB), e.carrinhosCliente?.has(U.clienteA), e.listasDesejos?.has(U.clienteA), e.notificacoes?.some((n) => n.usuarioId === U.clienteA), e.exportacoesDados?.has(U.clienteA), e.pedidos?.has('80000000-0000-4000-8000-000000000001')]).toEqual([false, true, false, false, false, false, true]);
    expect([e.avaliacoes.find((a) => a.id === FIXTURE_IDS.avaliacoes.av1)?.autorNome, e.avaliacoes.find((a) => a.id === FIXTURE_IDS.avaliacoes.av2)?.autorNome, e.sessoes.get('s-tok-a1')?.revogada, e.sessoes.get('s-tok-a2')?.revogada, req<S['Problema']>({ metodo: 'POST', caminho: '/conta/exportacao', headers: cli1, corpo: { senhaAtual: 'ClienteADev2026!' }, estado: e, agoraMs: AGORA })?.corpo.codigo]).toEqual(['Cliente', 'Bruno Santos', true, true, 'SESSAO_REVOGADA']);
  });

  it('integra tratarRota sem consumir body de outras rotas e serializa 200, 409 com pedidosPendentes e 204', async () => {
    const e = criarEstadoInicialMarco1(AGORA) as Estado; popularEstado(e);
    const cli = auth(e, U.clienteA, 'tok-tr'), lerCorpoJson = vi.fn(), enviarJson = vi.fn(), enviarProblema = vi.fn(), res = { writeHead: vi.fn(), end: vi.fn() };
    const base = { req: { headers: cli }, res, estado: e, instance: '/conta/exclusao', correlationId: 'cid-25', enviarJson, enviarProblema, lerCorpoJson };
    expect([await tratarRota({ ...base, metodo: 'PATCH', caminho: '/conta' }), await tratarRota({ ...base, metodo: 'GET', caminho: '/conta/exportacao' }), lerCorpoJson.mock.calls.length]).toEqual([false, false, 0]);
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: '/conta/exportacao', lerCorpoJson: vi.fn().mockRejectedValue(new SyntaxError('JSON ruim')) })).toBe(true);
    expect(enviarProblema).toHaveBeenCalledWith(res, expect.objectContaining({ status: 400, codigo: 'VALIDACAO_ENTRADA' }));
    e.pedidos?.set('80000000-0000-4000-8000-000000000077', { usuarioId: U.clienteA, clienteNome: 'Ana', pedido: criarPedido('80000000-0000-4000-8000-000000000077', 1077, 'PAGO') });
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: '/v1/conta/exclusao', lerCorpoJson: vi.fn().mockResolvedValue({ senhaAtual: 'ClienteADev2026!', confirmacao: true }) })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(res, 409, expect.objectContaining({ codigo: 'PEDIDOS_NAO_FINALIZADOS', pedidosPendentes: [{ id: '80000000-0000-4000-8000-000000000077', numero: 1077, status: 'PAGO' }] }), 'cid-25', { 'Content-Type': 'application/problem+json' });
    e.pedidos?.delete('80000000-0000-4000-8000-000000000077');
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: '/conta/exclusao', lerCorpoJson: vi.fn().mockResolvedValue({ senhaAtual: 'ClienteADev2026!', confirmacao: true }) })).toBe(true);
    expect([res.writeHead.mock.calls[0], res.end.mock.calls.length]).toEqual([[204, { 'X-Correlation-Id': 'cid-25' }], 1]);
  });
});
