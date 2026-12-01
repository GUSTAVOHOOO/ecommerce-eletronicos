import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularAdminContasInternas, tratarRota } from '@/e2e/mocks/stub-m4-contas-internas.mjs';

type S = components['schemas'];
type Auditoria = { acao: string; entidade: string; antes: unknown; depois: unknown };
type Estado = ReturnType<typeof criarEstadoInicialMarco1> & { auditoria?: Auditoria[] };
const U = FIXTURE_IDS.usuarios, AGORA_MS = Date.UTC(2026, 11, 1, 12, 0, 0);
const req = <T>(args: Parameters<typeof manipularAdminContasInternas>[0]) => manipularAdminContasInternas(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string, o?: { expiraEmMs?: number; revogada?: boolean }) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: o?.revogada ?? false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: o?.expiraEmMs ?? Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const adminPronto = (e: Estado, tok = 'adm') => { const u = e.usuarios.find((x) => x.id === U.admin); if (u) u.trocaSenhaObrigatoria = false; return auth(e, U.admin, tok); };
const semSegredos = (obj: unknown) => !/"(?:senha|senhaHash|senhaTemporaria|hash)"/i.test(JSON.stringify(obj));

describe('stub-m4-contas-internas', () => {
  it('enforca RBAC (401/403) nas 4 operacoes de contas internas', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado;
    const troca = auth(estado, U.admin, 'troca'), exp = auth(estado, U.admin, 'exp', { expiraEmMs: AGORA_MS - 1 }), rev = auth(estado, U.admin, 'rev', { revogada: true }), cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/contas-internas', headers: {}, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/contas-internas', headers: exp, corpo: {}, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.operador}`, headers: rev, corpo: { ativo: false }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/contas-internas', headers: troca, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/contas-internas/${U.operador}/redefinicao-senha`, headers: cli, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/contas-internas', headers: op, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual([401, 'NAO_AUTENTICADO', 'SESSAO_REVOGADA', 'TROCA_SENHA_OBRIGATORIA', 403, 'ACESSO_NEGADO']);
  });

  it('lista contas internas sem clientes/segredos, cria com senhaTemporaria unica e rejeita e-mail duplicado (409)', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado);
    const listaIni = req<S['ContasInternasPaginadasSaida']>({ metodo: 'GET', caminho: '/v1/admin/contas-internas', query: { page: 1, size: 10 }, headers: adm, estado, agoraMs: AGORA_MS });
    expect([listaIni?.status, listaIni?.corpo.total, listaIni?.corpo.itens.every((c) => c.papel === 'ADMINISTRADOR' || c.papel === 'OPERADOR_LOGISTICO'), semSegredos(listaIni?.corpo)]).toEqual([200, 2, true, true]);
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/contas-internas', query: { papel: 'CLIENTE' }, headers: adm, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/contas-internas', query: { ativo: 'sim' }, headers: adm, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/contas-internas', headers: adm, corpo: { nome: 'A', email: 'ruim', papel: 'CLIENTE' }, estado, agoraMs: AGORA_MS })?.corpo.erros.map((e) => e.campo),
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/contas-internas', headers: adm, corpo: { nome: 'Dup Cliente', email: 'CLIENTE.A@loja-eletronicos.local', papel: 'OPERADOR_LOGISTICO' }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual([400, 400, ['nome', 'email', 'papel'], 'EMAIL_JA_CADASTRADO']);

    const criada = req<S['ContaInternaComSenhaTemporariaSaida']>({ metodo: 'POST', caminho: '/admin/contas-internas', headers: adm, corpo: { nome: 'Marina Logistica', email: 'Marina.Log@loja-eletronicos.local', papel: 'OPERADOR_LOGISTICO' }, estado, agoraMs: AGORA_MS });
    expect([criada?.status, criada?.corpo.conta.email, criada?.corpo.conta.trocaSenhaObrigatoria, criada?.corpo.conta.ativo, (criada?.corpo.senhaTemporaria.length ?? 0) >= 12]).toEqual([201, 'marina.log@loja-eletronicos.local', true, true, true]);
    const dupInterna = req<S['Problema']>({ metodo: 'POST', caminho: '/admin/contas-internas', headers: adm, corpo: { nome: 'Outra Marina', email: 'MARINA.LOG@loja-eletronicos.local', papel: 'ADMINISTRADOR' }, estado, agoraMs: AGORA_MS });
    const aposGet = req<S['ContasInternasPaginadasSaida']>({ metodo: 'GET', caminho: '/admin/contas-internas', query: { papel: 'OPERADOR_LOGISTICO', ativo: 'true' }, headers: adm, estado, agoraMs: AGORA_MS });
    expect([dupInterna?.status, dupInterna?.corpo.codigo, aposGet?.corpo.total, semSegredos(aposGet?.corpo), JSON.stringify(aposGet?.corpo).includes(criada!.corpo.senhaTemporaria)]).toEqual([409, 'EMAIL_JA_CADASTRADO', 2, true, false]);
  });

  it('bloqueia auto-desativacao, auto-rebaixamento e ultimo Administrador ativo (RN-CON-07, D-50)', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado);
    expect([
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.admin}`, headers: adm, corpo: { ativo: false }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.admin}`, headers: adm, corpo: { papel: 'OPERADOR_LOGISTICO' }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.clienteA}`, headers: adm, corpo: { ativo: false }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'PATCH', caminho: '/admin/contas-internas/invalido', headers: adm, corpo: { ativo: false }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.operador}`, headers: adm, corpo: {}, estado, agoraMs: AGORA_MS })?.status,
    ]).toEqual(['AUTO_DESATIVACAO_PROIBIDA', 'ULTIMO_ADMINISTRADOR_ATIVO', 404, 400, 400]);

    const adm2Id = req<S['ContaInternaComSenhaTemporariaSaida']>({ metodo: 'POST', caminho: '/admin/contas-internas', headers: adm, corpo: { nome: 'Segundo Admin', email: 'admin2@loja-eletronicos.local', papel: 'ADMINISTRADOR' }, estado, agoraMs: AGORA_MS })!.corpo.conta.id;
    const autoDesat = req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.admin}`, headers: adm, corpo: { ativo: false }, estado, agoraMs: AGORA_MS });
    const autoReb = req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.admin}`, headers: adm, corpo: { papel: 'OPERADOR_LOGISTICO' }, estado, agoraMs: AGORA_MS });
    expect([autoDesat?.status, autoDesat?.corpo.codigo, autoReb?.status, autoReb?.corpo.codigo]).toEqual([409, 'AUTO_DESATIVACAO_PROIBIDA', 409, 'AUTO_DESATIVACAO_PROIBIDA']);
    const uAdm2 = estado.usuarios.find((u) => u.id === adm2Id)!;
    uAdm2.trocaSenhaObrigatoria = false;
    const tokAdm2 = auth(estado, adm2Id, 'adm2-sess');
    const desatAdm2 = req<S['ContaInternaAtualizadaSaida']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${adm2Id}`, headers: adm, corpo: { ativo: false }, estado, agoraMs: AGORA_MS });
    expect([desatAdm2?.status, desatAdm2?.corpo.conta.ativo, desatAdm2?.corpo.conta.desativadoEm !== null, desatAdm2?.corpo.senhaTemporaria, estado.sessoes.get('s-adm2-sess')?.revogada, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/contas-internas', headers: tokAdm2, estado, agoraMs: AGORA_MS })?.corpo.codigo]).toEqual([200, false, true, null, true, 'SESSAO_REVOGADA']);
  });

  it('revoga sessoes em mudanca de papel, desativacao e redefinicao, e gera nova senhaTemporaria ao reativar/redefinir', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado);
    auth(estado, U.operador, 'op-s1');
    auth(estado, U.operador, 'op-s2');
    const prom = req<S['ContaInternaAtualizadaSaida']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.operador}`, headers: adm, corpo: { papel: 'ADMINISTRADOR' }, estado, agoraMs: AGORA_MS });
    expect([prom?.status, prom?.corpo.conta.papel, prom?.corpo.senhaTemporaria, estado.sessoes.get('s-op-s1')?.revogada, estado.sessoes.get('s-op-s2')?.revogada]).toEqual([200, 'ADMINISTRADOR', null, true, true]);

    const tokOp3 = auth(estado, U.operador, 'op-s3');
    const redef = req<S['SenhaTemporariaSaida']>({ metodo: 'POST', caminho: `/admin/contas-internas/${U.operador}/redefinicao-senha`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([redef?.status, redef?.corpo.usuarioId, (redef?.corpo.senhaTemporaria.length ?? 0) >= 12, estado.sessoes.get('s-op-s3')?.revogada, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/contas-internas', headers: tokOp3, estado, agoraMs: AGORA_MS })?.corpo.codigo]).toEqual([200, U.operador, true, true, 'SESSAO_REVOGADA']);

    const desat = req<S['ContaInternaAtualizadaSaida']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.operador}`, headers: adm, corpo: { ativo: false }, estado, agoraMs: AGORA_MS });
    const reat = req<S['ContaInternaAtualizadaSaida']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.operador}`, headers: adm, corpo: { ativo: true }, estado, agoraMs: AGORA_MS });
    const noopAtivo = req<S['ContaInternaAtualizadaSaida']>({ metodo: 'PATCH', caminho: `/admin/contas-internas/${U.operador}`, headers: adm, corpo: { ativo: true }, estado, agoraMs: AGORA_MS });
    const lista = req<S['ContasInternasPaginadasSaida']>({ metodo: 'GET', caminho: '/admin/contas-internas', headers: adm, estado, agoraMs: AGORA_MS });
    expect([desat?.corpo.conta.ativo, reat?.status, reat?.corpo.conta.ativo, reat?.corpo.conta.desativadoEm, reat?.corpo.conta.trocaSenhaObrigatoria, typeof reat?.corpo.senhaTemporaria, reat?.corpo.senhaTemporaria !== redef?.corpo.senhaTemporaria, noopAtivo?.corpo.senhaTemporaria, semSegredos(lista?.corpo), semSegredos(estado.auditoria)]).toEqual([false, 200, true, null, true, 'string', true, null, true, true]);
    expect(req<S['Problema']>({ metodo: 'POST', caminho: `/admin/contas-internas/${U.clienteA}/redefinicao-senha`, headers: adm, estado, agoraMs: AGORA_MS })?.status).toBe(404);
  });

  it('integra tratarRota para rotas proprias, JSON invalido e delegacao para outros modulos', async () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado), enviarJson = vi.fn(), enviarProblema = vi.fn();
    const base = { req: { headers: adm }, res: {}, estado, url: new URL('http://127.0.0.1/admin/contas-internas'), instance: '/admin/contas-internas', correlationId: 'cid-17', enviarJson, enviarProblema, lerCorpoJson: vi.fn() };
    expect(await tratarRota({ ...base, metodo: 'GET', caminho: '/admin/cupons' })).toBe(false);
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: '/admin/contas-internas', lerCorpoJson: vi.fn().mockRejectedValue(new SyntaxError('JSON ruim')) })).toBe(true);
    expect(enviarProblema).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 400, codigo: 'VALIDACAO_ENTRADA' }));
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/admin/contas-internas/${U.operador}/redefinicao-senha` })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 200, expect.objectContaining({ usuarioId: U.operador }), 'cid-17', {});
  });
});
