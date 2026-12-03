import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularAdminFreteAvaliacoes, tratarRota } from '@/e2e/mocks/stub-m4-frete-avaliacoes.mjs';

type S = components['schemas'];
type ProdComResumo = ReturnType<typeof criarEstadoInicialMarco1>['produtos'][number] & { notaMedia?: number | null; totalAvaliacoes?: number };
type Estado = ReturnType<typeof criarEstadoInicialMarco1> & { regioesFrete?: Record<string, S['RegiaoFreteSaida']>; auditoria?: Array<{ acao: string; entidade: string }> };
const U = FIXTURE_IDS.usuarios, P = FIXTURE_IDS.produtos, AV = FIXTURE_IDS.avaliacoes, AGORA_MS = Date.UTC(2026, 11, 1, 12, 0, 0);
const req = <T>(args: Parameters<typeof manipularAdminFreteAvaliacoes>[0]) => manipularAdminFreteAvaliacoes(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string, o?: { expiraEmMs?: number; revogada?: boolean }) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: o?.revogada ?? false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: o?.expiraEmMs ?? Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const adminPronto = (e: Estado, tok = 'adm') => { const u = e.usuarios.find((x) => x.id === U.admin); if (u) u.trocaSenhaObrigatoria = false; return auth(e, U.admin, tok); };

describe('stub-m4-frete-avaliacoes', () => {
  it('enforca RBAC (401/403) nas rotas admin de frete e avaliacoes', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado;
    const troca = auth(estado, U.admin, 'troca'), exp = auth(estado, U.admin, 'exp', { expiraEmMs: AGORA_MS - 1 }), rev = auth(estado, U.admin, 'rev', { revogada: true }), cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/frete/regioes', headers: {}, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'PUT', caminho: '/admin/frete/regioes/0', headers: exp, corpo: {}, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/avaliacoes', headers: rev, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/frete/regioes', headers: troca, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av1}/ocultacao`, headers: cli, corpo: { motivo: 'Abusiva' }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av5Oculta}/exibicao`, headers: op, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual([401, 'NAO_AUTENTICADO', 'SESSAO_REVOGADA', 'TROCA_SENHA_OBRIGATORIA', 403, 'ACESSO_NEGADO']);
  });

  it('lista as 10 regioes, rejeita buraco/sobreposicao/inicio!=0/faixa fechada (400) e atualiza com auditoria', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado);
    const lista = req<S['ListaRegioesFreteSaida']>({ metodo: 'GET', caminho: '/v1/admin/frete/regioes', headers: adm, estado, agoraMs: AGORA_MS });
    expect([lista?.status, lista?.corpo.itens.length, lista?.corpo.itens.map((r) => r.digitoCep).join('')]).toEqual([200, 10, '0123456789']);
    const put = (digito: string, corpo: Record<string, unknown>) => req<S['Problema']>({ metodo: 'PUT', caminho: `/admin/frete/regioes/${digito}`, headers: adm, corpo, estado, agoraMs: AGORA_MS });
    expect([
      put('10', { prazoEntregaDiasUteis: 3, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: null, valorCentavos: 1000 }] })?.status,
      put('0', { prazoEntregaDiasUteis: 0, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: null, valorCentavos: -1 }] })?.corpo.codigo,
      put('0', { prazoEntregaDiasUteis: 3, faixas: [{ pesoMinGramas: 100, pesoMaxGramas: null, valorCentavos: 1000 }] })?.corpo.codigo,
      put('0', { prazoEntregaDiasUteis: 3, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 1000 }, { pesoMinGramas: 1500, pesoMaxGramas: null, valorCentavos: 2000 }] })?.status,
      put('0', { prazoEntregaDiasUteis: 3, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 1000 }, { pesoMinGramas: 800, pesoMaxGramas: null, valorCentavos: 2000 }] })?.corpo.codigo,
      put('0', { prazoEntregaDiasUteis: 3, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 1000 }] })?.status,
      put('0', { prazoEntregaDiasUteis: 3, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: null, valorCentavos: 1000 }, { pesoMinGramas: 1000, pesoMaxGramas: null, valorCentavos: 2000 }] })?.status,
    ]).toEqual([400, 'VALIDACAO_ENTRADA', 'FAIXAS_FRETE_INVALIDAS', 400, 'FAIXAS_FRETE_INVALIDAS', 400, 400]);
    const upd = req<S['RegiaoFreteSaida']>({ metodo: 'PUT', caminho: '/admin/frete/regioes/0', headers: adm, corpo: { prazoEntregaDiasUteis: 5, faixas: [{ pesoMinGramas: 0, pesoMaxGramas: 1000, valorCentavos: 0 }, { pesoMinGramas: 1000, pesoMaxGramas: null, valorCentavos: 2590 }] }, estado, agoraMs: AGORA_MS });
    expect([upd?.status, upd?.corpo.digitoCep, upd?.corpo.prazoEntregaDiasUteis, upd?.corpo.faixas.length, upd?.corpo.faixas[0]?.valorCentavos, estado.regioesFrete?.['0']?.prazoEntregaDiasUteis, estado.auditoria?.[0]?.acao]).toEqual([200, '0', 5, 2, 0, 5, 'ATUALIZAR']);
  });

  it('lista avaliacoes com filtros/paginacao, exige motivo ao ocultar (400) e recalcula media publica ao ocultar/reexibir', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado);
    const prod = estado.produtos.find((p) => p.id === P.foneAnc) as ProdComResumo;
    const pag = req<S['AvaliacoesAdminPaginadasSaida']>({ metodo: 'GET', caminho: '/v1/admin/avaliacoes', query: { produtoId: P.foneAnc, oculta: 'false', page: 1, size: 1 }, headers: adm, estado, agoraMs: AGORA_MS });
    const porNota = req<S['AvaliacoesAdminPaginadasSaida']>({ metodo: 'GET', caminho: '/admin/avaliacoes', query: { nota: 1, oculta: 'true', criadoDe: '2026-11-17T00:00:00.000Z', criadoAte: '2026-11-18T00:00:00.000Z' }, headers: adm, estado, agoraMs: AGORA_MS });
    expect([pag?.status, pag?.corpo.total, pag?.corpo.itens.length, pag?.corpo.itens[0]?.clienteId ? true : false, porNota?.corpo.total, porNota?.corpo.itens[0]?.id]).toEqual([200, 2, 1, true, 1, AV.av5Oculta]);
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/avaliacoes', query: { nota: 6 }, headers: adm, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av3}/ocultacao`, headers: adm, corpo: {}, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av3}/ocultacao`, headers: adm, corpo: { motivo: '   ' }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av3}/ocultacao`, headers: adm, corpo: { motivo: 'curt' }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/avaliacoes/invalido/ocultacao', headers: adm, corpo: { motivo: 'Linguagem ofensiva' }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/avaliacoes/00000000-0000-4000-8000-000000000099/exibicao', headers: adm, estado, agoraMs: AGORA_MS })?.status,
    ]).toEqual([400, 400, 400, 400, 400, 404]);
    const oc1 = req<S['AvaliacaoAdminSaida']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av3}/ocultacao`, headers: adm, corpo: { motivo: 'Linguagem ofensiva' }, estado, agoraMs: AGORA_MS });
    expect([oc1?.status, oc1?.corpo.oculta, oc1?.corpo.motivoOcultacao, oc1?.corpo.ocultadaPorNome, prod.notaMedia, prod.totalAvaliacoes]).toEqual([200, true, 'Linguagem ofensiva', 'Administrador Inicial', 4, 1]);
    req<S['AvaliacaoAdminSaida']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av4}/ocultacao`, headers: adm, corpo: { motivo: 'Spam repetido' }, estado, agoraMs: AGORA_MS });
    expect([prod.notaMedia, prod.totalAvaliacoes]).toEqual([null, 0]);
    const ex1 = req<S['AvaliacaoAdminSaida']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av5Oculta}/exibicao`, headers: adm, estado, agoraMs: AGORA_MS });
    const ex2 = req<S['AvaliacaoAdminSaida']>({ metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av3}/exibicao`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([ex1?.status, ex1?.corpo.oculta, ex1?.corpo.motivoOcultacao, ex1?.corpo.ocultadaPorNome, ex1?.corpo.ocultadaEm, ex2?.status, prod.notaMedia, prod.totalAvaliacoes, estado.auditoria?.map((a) => a.acao)]).toEqual([200, false, null, null, null, 200, 3, 2, ['OCULTAR', 'OCULTAR', 'EXIBIR', 'EXIBIR']]);
  });

  it('integra tratarRota para rotas proprias, JSON invalido e delegacao para outros modulos', async () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS) as Estado, adm = adminPronto(estado), enviarJson = vi.fn(), enviarProblema = vi.fn();
    const base = { req: { headers: adm }, res: {}, estado, url: new URL('http://127.0.0.1/admin/frete/regioes'), instance: '/admin/frete/regioes', correlationId: 'cid-15', enviarJson, enviarProblema, lerCorpoJson: vi.fn() };
    expect(await tratarRota({ ...base, metodo: 'GET', caminho: '/admin/cupons' })).toBe(false);
    expect(await tratarRota({ ...base, metodo: 'PUT', caminho: '/admin/frete/regioes/0', lerCorpoJson: vi.fn().mockRejectedValue(new SyntaxError('JSON ruim')) })).toBe(true);
    expect(enviarProblema).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 400, codigo: 'VALIDACAO_ENTRADA' }));
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/admin/avaliacoes/${AV.av1}/ocultacao`, lerCorpoJson: vi.fn().mockResolvedValue({ motivo: 'Conteudo improprio' }) })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 200, expect.objectContaining({ id: AV.av1, oculta: true, motivoOcultacao: 'Conteudo improprio' }), 'cid-15', {});
  });
});
