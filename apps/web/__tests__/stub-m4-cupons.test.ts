import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularAdminCupons, tratarRota } from '@/e2e/mocks/stub-m4-cupons.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1> & { pedidos?: Map<string, Record<string, unknown>>; auditoria?: Array<{ acao: string; entidade: string }> };
const U = FIXTURE_IDS.usuarios, AGORA_MS = Date.UTC(2026, 11, 1, 12, 0, 0), DIA = 86_400_000, iso = (d: number) => new Date(AGORA_MS + d * DIA).toISOString();
const req = <T>(args: Parameters<typeof manipularAdminCupons>[0]) => manipularAdminCupons(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string, o?: { expiraEmMs?: number; revogada?: boolean }) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: o?.revogada ?? false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: o?.expiraEmMs ?? Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const adminPronto = (e: Estado, tok = 'adm') => { const u = e.usuarios.find((x) => x.id === U.admin); if (u) u.trocaSenhaObrigatoria = false; return auth(e, U.admin, tok); };
const regPed = (e: Estado, p: { id: string; numero: number; usuarioId: string; clienteNome: string; cupomCodigo: string; desconto: number; criadoEm: string; canceladoEm?: string | null }) => {
  (e.pedidos ??= new Map()).set(p.id, { usuarioId: p.usuarioId, clienteNome: p.clienteNome, pedido: { id: p.id, numero: p.numero, status: p.canceladoEm ? 'CANCELADO' : 'PAGO', cupomCodigo: p.cupomCodigo, descontoCupomCentavos: p.desconto, criadoEm: p.criadoEm, canceladoEm: p.canceladoEm ?? null } });
};

describe('stub-m4-cupons', () => {
  it('enforca RBAC (401/403) nas rotas admin de cupons', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado;
    const troca = auth(estado, U.admin, 'troca'), exp = auth(estado, U.admin, 'exp', { expiraEmMs: AGORA_MS - 1 }), rev = auth(estado, U.admin, 'rev', { revogada: true }), cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons', headers: {}, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons', headers: exp, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/cupons', headers: rev, corpo: {}, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons', headers: troca, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons/80000000-0000-4000-8000-000000000001', headers: cli, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons/80000000-0000-4000-8000-000000000001/usos', headers: op, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual([401, 'NAO_AUTENTICADO', 'SESSAO_REVOGADA', 'TROCA_SENHA_OBRIGATORIA', 403, 'ACESSO_NEGADO']);
  });

  it('lista paginado com filtros, valida criacao e garante unicidade case-insensitive do codigo', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado);
    const lista = req<S['CuponsAdminPaginadosSaida']>({ metodo: 'GET', caminho: '/v1/admin/cupons', query: { busca: 'perc', ativo: 'true', page: 1, size: 1 }, headers: adm, estado, agoraMs: AGORA_MS });
    expect([lista?.status, lista?.corpo.total, lista?.corpo.itens.length, lista?.corpo.page, lista?.corpo.size]).toEqual([200, 2, 1, 1, 1]);
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons', query: { ativo: 'talvez' }, headers: adm, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/cupons', headers: adm, corpo: { codigo: 'fixo50', tipo: 'VALOR_FIXO', valorCentavos: 1000, validoDe: iso(0), validoAte: iso(5), umUsoPorCliente: false, acumulaComPromocao: true }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/cupons', headers: adm, corpo: { codigo: 'INV1', tipo: 'PERCENTUAL', percentual: 101, validoDe: iso(0), validoAte: iso(5), umUsoPorCliente: false, acumulaComPromocao: true }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/cupons', headers: adm, corpo: { codigo: 'INV2', tipo: 'VALOR_FIXO', valorCentavos: 1000, tetoDescontoCentavos: 500, validoDe: iso(5), validoAte: iso(1), limiteUsos: 0, valorMinimoPedidoCentavos: 0, umUsoPorCliente: false, acumulaComPromocao: true }, estado, agoraMs: AGORA_MS })?.corpo.erros.map((e) => e.campo),
    ]).toEqual([400, 'CUPOM_DUPLICADO', 400, ['tetoDescontoCentavos', 'validoAte', 'limiteUsos', 'valorMinimoPedidoCentavos']]);
    const criado = req<S['CupomAdminSaida']>({ metodo: 'POST', caminho: '/admin/cupons', headers: adm, corpo: { codigo: 'verao_20', tipo: 'PERCENTUAL', percentual: 20, tetoDescontoCentavos: 8000, validoDe: iso(0), validoAte: iso(10), limiteUsos: 5, valorMinimoPedidoCentavos: 20000, umUsoPorCliente: true, acumulaComPromocao: false }, estado, agoraMs: AGORA_MS });
    const dup = req<S['Problema']>({ metodo: 'POST', caminho: '/admin/cupons', headers: adm, corpo: { codigo: 'VERAO_20', tipo: 'VALOR_FIXO', valorCentavos: 500, validoDe: iso(0), validoAte: iso(5), umUsoPorCliente: false, acumulaComPromocao: true }, estado, agoraMs: AGORA_MS });
    expect([criado?.status, criado?.corpo.codigo, criado?.corpo.jaUtilizado, criado?.corpo.usos, dup?.status, dup?.corpo.codigo]).toEqual([201, 'VERAO_20', false, 0, 409, 'CUPOM_DUPLICADO']);
  });

  it('permite edicao pre-uso, aplica trava RN-PRC-15 pos-uso, desativa e audita', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado);
    const id = req<S['CupomAdminSaida']>({ metodo: 'POST', caminho: '/admin/cupons', headers: adm, corpo: { codigo: 'OUTONO10', tipo: 'VALOR_FIXO', valorCentavos: 1000, validoDe: iso(-1), validoAte: iso(10), limiteUsos: 5, valorMinimoPedidoCentavos: 10000, umUsoPorCliente: false, acumulaComPromocao: true }, estado, agoraMs: AGORA_MS })!.corpo.id;
    const preUso = req<S['CupomAdminSaida']>({ metodo: 'PATCH', caminho: `/admin/cupons/${id}`, headers: adm, corpo: { codigo: 'OUTONO15', tipo: 'PERCENTUAL', percentual: 15, tetoDescontoCentavos: 4000 }, estado, agoraMs: AGORA_MS });
    expect([preUso?.status, preUso?.corpo.codigo, preUso?.corpo.tipo, preUso?.corpo.percentual, preUso?.corpo.valorCentavos]).toEqual([200, 'OUTONO15', 'PERCENTUAL', 15, null]);
    regPed(estado, { id: '99000000-0000-4000-8000-000000000001', numero: 100001, usuarioId: U.clienteA, clienteNome: 'Ana Oliveira', cupomCodigo: 'OUTONO15', desconto: 3000, criadoEm: iso(0) });
    regPed(estado, { id: '99000000-0000-4000-8000-000000000002', numero: 100002, usuarioId: U.clienteB, clienteNome: 'Bruno Santos', cupomCodigo: 'OUTONO15', desconto: 2500, criadoEm: iso(1) });
    const det = req<S['CupomAdminSaida']>({ metodo: 'GET', caminho: `/admin/cupons/${id}`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([det?.status, det?.corpo.usos, det?.corpo.jaUtilizado]).toEqual([200, 2, true]);
    expect([
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/cupons/${id}`, headers: adm, corpo: { tipo: 'VALOR_FIXO', valorCentavos: 500 }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/cupons/${id}`, headers: adm, corpo: { percentual: 30 }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/cupons/${id}`, headers: adm, corpo: { codigo: 'OUTRO99' }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/cupons/${id}`, headers: adm, corpo: { limiteUsos: 1 }, estado, agoraMs: AGORA_MS })?.status,
    ]).toEqual(['CUPOM_JA_UTILIZADO', 409, 'CUPOM_JA_UTILIZADO', 400]);
    const desat = req<S['CupomAdminSaida']>({ metodo: 'PATCH', caminho: `/admin/cupons/${id}`, headers: adm, corpo: { ativo: false, validoAte: iso(20), limiteUsos: 10 }, estado, agoraMs: AGORA_MS });
    expect([desat?.status, desat?.corpo.ativo, desat?.corpo.limiteUsos, desat?.corpo.validoAte, estado.auditoria?.map((a) => a.acao)]).toEqual([200, false, 10, iso(20), ['CRIAR', 'ATUALIZAR', 'ATUALIZAR']]);
  });

  it('lista historico paginado de usos e devolucoes RN-PRC-14 e integra tratarRota', async () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado), fixoId = '80000000-0000-4000-8000-000000000001';
    regPed(estado, { id: '99000000-0000-4000-8000-000000000010', numero: 100010, usuarioId: U.clienteA, clienteNome: 'Ana Oliveira', cupomCodigo: 'FIXO50', desconto: 5000, criadoEm: iso(-2), canceladoEm: iso(-1) });
    regPed(estado, { id: '99000000-0000-4000-8000-000000000011', numero: 100011, usuarioId: U.clienteB, clienteNome: 'Bruno Santos', cupomCodigo: 'FIXO50', desconto: 5000, criadoEm: iso(0) });
    const p1 = req<S['UsosCupomPaginadosSaida']>({ metodo: 'GET', caminho: `/admin/cupons/${fixoId}/usos`, query: { page: 1, size: 1 }, headers: adm, estado, agoraMs: AGORA_MS });
    const p2 = req<S['UsosCupomPaginadosSaida']>({ metodo: 'GET', caminho: `/admin/cupons/${fixoId}/usos`, query: { page: 2, size: 1 }, headers: adm, estado, agoraMs: AGORA_MS });
    expect([p1?.status, p1?.corpo.totalUsosAtivos, p1?.corpo.totalDevolvidos, p1?.corpo.total, p1?.corpo.itens[0]?.numeroPedido, p1?.corpo.itens[0]?.devolvidoEm, p2?.corpo.itens[0]?.numeroPedido, p2?.corpo.itens[0]?.devolvidoEm]).toEqual([200, 1, 1, 2, 100011, null, 100010, iso(-1)]);
    expect([req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons/invalido', headers: adm, estado, agoraMs: AGORA_MS })?.status, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/cupons/00000000-0000-4000-8000-000000000099/usos', headers: adm, estado, agoraMs: AGORA_MS })?.status]).toEqual([400, 404]);
    const enviarJson = vi.fn(), enviarProblema = vi.fn(), base = { req: { headers: adm }, res: {}, estado, url: new URL('http://127.0.0.1/admin/cupons'), instance: '/admin/cupons', correlationId: 'cid-12', enviarJson, enviarProblema, lerCorpoJson: vi.fn() };
    expect(await tratarRota({ ...base, metodo: 'GET', caminho: '/admin/produtos' })).toBe(false);
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: '/admin/cupons', lerCorpoJson: vi.fn().mockRejectedValue(new SyntaxError('JSON ruim')) })).toBe(true);
    expect(enviarProblema).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 400, codigo: 'VALIDACAO_ENTRADA' }));
    expect(await tratarRota({ ...base, metodo: 'GET', caminho: `/admin/cupons/${fixoId}/usos` })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 200, expect.objectContaining({ totalUsosAtivos: 1, totalDevolvidos: 1 }), 'cid-12', {});
  });
});
