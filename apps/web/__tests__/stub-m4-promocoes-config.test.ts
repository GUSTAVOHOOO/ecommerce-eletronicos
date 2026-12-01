import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularAdminPromocoesConfig, tratarRota } from '@/e2e/mocks/stub-m4-promocoes-config.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const U = FIXTURE_IDS.usuarios, P = FIXTURE_IDS.produtos, PR = FIXTURE_IDS.promocoes, AGORA_MS = Date.UTC(2026, 11, 1, 12, 0, 0), DIA = 86_400_000;
const iso = (dias: number) => new Date(AGORA_MS + dias * DIA).toISOString();
const req = <T>(args: Parameters<typeof manipularAdminPromocoesConfig>[0]) => manipularAdminPromocoesConfig(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string, o?: { expiraEmMs?: number; revogada?: boolean }) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: o?.revogada ?? false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: o?.expiraEmMs ?? Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const adminPronto = (e: Estado, tok = 'adm') => { const u = e.usuarios.find((x) => x.id === U.admin); if (u) u.trocaSenhaObrigatoria = false; return auth(e, U.admin, tok); };

describe('stub-m4-promocoes-config', () => {
  it('enforca RBAC (401/403) em promocoes e configuracoes', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS), troca = auth(estado, U.admin, 'troca'), exp = auth(estado, U.admin, 'exp', { expiraEmMs: AGORA_MS - 1 }), rev = auth(estado, U.admin, 'rev', { revogada: true }), cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: {}, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/configuracoes', headers: exp, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'PUT', caminho: '/admin/configuracoes', headers: rev, corpo: {}, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/configuracoes', headers: troca, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: cli, corpo: {}, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'DELETE', caminho: `/admin/promocoes/${PR.smartphoneApexFutura}`, headers: op, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual([401, 'NAO_AUTENTICADO', 'SESSAO_REVOGADA', 'TROCA_SENHA_OBRIGATORIA', 403, 'ACESSO_NEGADO']);
  });

  it('valida preco >= normal, periodo invalido, sobreposicao 409 e intervalo adjacente permitido', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS), adm = adminPronto(estado);
    const lista = req<S['PromocoesPaginadasSaida']>({ metodo: 'GET', caminho: `/v1/admin/produtos/${P.notebookUltraSlim}/promocoes`, query: { page: 1, size: 10 }, headers: adm, estado, agoraMs: AGORA_MS });
    expect([lista?.status, lista?.corpo.total, lista?.corpo.itens[0]?.id, lista?.corpo.itens[0]?.vigente]).toEqual([200, 1, PR.notebookUltraSlim, true]);
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 0, inicioEm: iso(1), fimEm: iso(3) }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 449900, inicioEm: iso(1), fimEm: iso(3) }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 500000, inicioEm: iso(1), fimEm: iso(3) }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 399900, inicioEm: iso(3), fimEm: iso(3) }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos/invalido/promocoes', headers: adm, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos/00000000-0000-4000-8000-000000000099/promocoes', headers: adm, estado, agoraMs: AGORA_MS })?.status,
    ]).toEqual([400, 'PRECO_PROMOCIONAL_INVALIDO', 422, 'PRECO_PROMOCIONAL_INVALIDO', 400, 404]);
    const criada = req<S['PromocaoSaida']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 399900, inicioEm: iso(2), fimEm: iso(5) }, estado, agoraMs: AGORA_MS });
    const conflito = req<S['ProblemaPromocaoSobreposta']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 389900, inicioEm: iso(4), fimEm: iso(7) }, estado, agoraMs: AGORA_MS });
    const adjacente = req<S['PromocaoSaida']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 379900, inicioEm: iso(5), fimEm: iso(8) }, estado, agoraMs: AGORA_MS });
    expect([criada?.status, criada?.corpo.vigente, conflito?.status, conflito?.corpo.codigo, conflito?.corpo.promocaoConflitante.id, adjacente?.status]).toEqual([201, false, 409, 'PROMOCAO_SOBREPOSTA', criada!.corpo.id, 201]);
  });

  it('encerra promocao vigente, recusa excluir vigente/passada e exclui apenas futura', () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS), adm = adminPronto(estado);
    expect([
      req<S['Problema']>({ metodo: 'DELETE', caminho: `/admin/promocoes/${PR.notebookUltraSlim}`, headers: adm, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/promocoes/${PR.smartphoneApexFutura}/encerramento`, headers: adm, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual(['PROMOCAO_JA_INICIADA', 'PROMOCAO_NAO_VIGENTE']);
    const enc = req<S['PromocaoSaida']>({ metodo: 'POST', caminho: `/admin/promocoes/${PR.notebookUltraSlim}/encerramento`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([enc?.status, enc?.corpo.vigente, enc?.corpo.fimEm, estado.produtos.find((p) => p.id === P.notebookUltraSlim)?.promocao]).toEqual([200, false, new Date(AGORA_MS).toISOString(), null]);
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: `/admin/promocoes/${PR.notebookUltraSlim}/encerramento`, headers: adm, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'DELETE', caminho: `/admin/promocoes/${PR.notebookUltraSlim}`, headers: adm, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['PromocaoSaida']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookUltraSlim}/promocoes`, headers: adm, corpo: { precoPromocionalCentavos: 329900, inicioEm: iso(0), fimEm: iso(4) }, estado, agoraMs: AGORA_MS })?.status,
      req<null>({ metodo: 'DELETE', caminho: `/admin/promocoes/${PR.smartphoneApexFutura}`, headers: adm, estado, agoraMs: AGORA_MS })?.status,
    ]).toEqual([409, 'PROMOCAO_JA_INICIADA', 201, 204]);
    expect((estado as Estado & { auditoria?: Array<{ acao: string }> }).auditoria?.map((a) => a.acao)).toEqual(['ENCERRAR', 'CRIAR', 'EXCLUIR']);
  });

  it('le e atualiza configuracoes da loja rejeitando limites <= 0 ou fora de faixa + tratarRota', async () => {
    const estado = criarEstadoInicialMarco1(AGORA_MS), adm = adminPronto(estado);
    const ini = req<S['ConfiguracoesLojaSaida']>({ metodo: 'GET', caminho: '/admin/configuracoes', headers: adm, estado, agoraMs: AGORA_MS });
    expect([ini?.status, ini?.corpo.freteGratisAcimaDeCentavos, ini?.corpo.maxUnidadesPorProduto, ini?.corpo.maxPedidosAguardando, ini?.corpo.parcelaMinimaCentavos]).toEqual([200, 29900, 5, 3, 5000]);
    const inv = req<S['Problema']>({ metodo: 'PUT', caminho: '/admin/configuracoes', headers: adm, corpo: { freteGratisAcimaDeCentavos: -10, maxUnidadesPorProduto: 0, maxPedidosAguardando: 51, parcelaMinimaCentavos: 1.5 }, estado, agoraMs: AGORA_MS });
    const extra = req<S['Problema']>({ metodo: 'PUT', caminho: '/admin/configuracoes', headers: adm, corpo: { freteGratisAcimaDeCentavos: 100, maxUnidadesPorProduto: 5, maxPedidosAguardando: 3, parcelaMinimaCentavos: 100, extra: 1 }, estado, agoraMs: AGORA_MS });
    expect([inv?.status, inv?.corpo.erros.map((e) => e.campo), extra?.status]).toEqual([400, ['freteGratisAcimaDeCentavos', 'maxUnidadesPorProduto', 'maxPedidosAguardando', 'parcelaMinimaCentavos'], 400]);
    const upd = req<S['ConfiguracoesLojaSaida']>({ metodo: 'PUT', caminho: '/v1/admin/configuracoes', headers: adm, corpo: { freteGratisAcimaDeCentavos: 35000, maxUnidadesPorProduto: 8, maxPedidosAguardando: 4, parcelaMinimaCentavos: 7500 }, estado, agoraMs: AGORA_MS });
    expect([upd?.status, upd?.corpo.freteGratisAcimaDeCentavos, upd?.corpo.maxUnidadesPorProduto, upd?.corpo.atualizadoEm]).toEqual([200, 35000, 8, new Date(AGORA_MS).toISOString()]);
    const enviarJson = vi.fn(), enviarProblema = vi.fn(), writeHead = vi.fn(), end = vi.fn();
    const base = { req: { headers: adm }, res: { writeHead, end }, estado, url: new URL('http://127.0.0.1/admin/configuracoes'), instance: '/admin/configuracoes', correlationId: 'cid-9', enviarJson, enviarProblema, lerCorpoJson: vi.fn() };
    expect(await tratarRota({ ...base, metodo: 'GET', caminho: `/admin/produtos/${P.notebookPro}` })).toBe(false);
    expect(await tratarRota({ ...base, metodo: 'POST', caminho: `/admin/produtos/${P.notebookUltraSlim}/promocoes`, lerCorpoJson: vi.fn().mockResolvedValue({ precoPromocionalCentavos: 310000, inicioEm: iso(0), fimEm: iso(5) }) })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 409, expect.objectContaining({ codigo: 'PROMOCAO_SOBREPOSTA', promocaoConflitante: expect.objectContaining({ id: PR.notebookUltraSlim }) }), 'cid-9', { 'Content-Type': 'application/problem+json' });
  });
});
