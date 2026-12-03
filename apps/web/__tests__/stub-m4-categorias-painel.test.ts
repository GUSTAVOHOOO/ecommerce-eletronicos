import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { garantirEstadoLogistica } from '@/e2e/mocks/stub-m3-logistica.mjs';
import { autenticarAdmin, erroAdmin, manipularAdminCategoriasPainel, paginarAdmin, proximoUuidAdmin, registrarAuditoria, tratarRota } from '@/e2e/mocks/stub-m4-categorias-painel.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const U = FIXTURE_IDS.usuarios, C = FIXTURE_IDS.categorias, SUB = FIXTURE_IDS.subcategorias, P = FIXTURE_IDS.produtos, AGORA_MS = Date.UTC(2026, 10, 30, 15, 0, 0);
const req = <T>(args: Parameters<typeof manipularAdminCategoriasPainel>[0]) => manipularAdminCategoriasPainel(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string, o?: { expiraEmMs?: number; revogada?: boolean }) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: o?.revogada ?? false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: o?.expiraEmMs ?? Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const adminPronto = (e: Estado, tok = 'adm') => { const u = e.usuarios.find((x) => x.id === U.admin); if (u) u.trocaSenhaObrigatoria = false; return auth(e, U.admin, tok); };
function inserirPedido(e: Estado, numero: number, status: S['StatusPedido'], totalCentavos: number, pagoEm: string | null, estornos: S['EstornoSaida'][] = []) {
  const mapa = ((e as Estado & { pedidos?: Map<string, unknown> }).pedidos ??= new Map()), id = `80000000-0000-4000-8000-${String(numero).padStart(12, '0')}`;
  mapa.set(id, { usuarioId: U.clienteA, clienteNome: 'Ana Oliveira', pedido: { id, numero, status, totalCentavos, pagoEm, criadoEm: pagoEm ?? new Date(AGORA_MS).toISOString(), estornos, itens: [], historico: [], pagamentos: [] } });
  return id;
}

describe('stub-m4-categorias-painel', () => {
  it('enforca RBAC (401 ausente/expirado/revogado, 403 troca obrigatoria/cliente/operador) e helpers compartilhados', () => {
    const estado = criarEstadoInicialMarco1(), admTroca = auth(estado, U.admin, 'adm-troca'), exp = auth(estado, U.admin, 'exp', { expiraEmMs: AGORA_MS - 1 }), rev = auth(estado, U.admin, 'rev', { revogada: true }), cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    expect([autenticarAdmin({}, estado, AGORA_MS).falha?.status, autenticarAdmin(exp, estado, AGORA_MS).falha?.corpo.codigo, autenticarAdmin(rev, estado, AGORA_MS).falha?.corpo.codigo]).toEqual([401, 'NAO_AUTENTICADO', 'SESSAO_REVOGADA']);
    expect([req<S['Problema']>({ metodo: 'GET', caminho: '/admin/painel', headers: admTroca, estado, agoraMs: AGORA_MS })?.corpo.codigo, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/categorias', headers: cli, estado, agoraMs: AGORA_MS })?.corpo.codigo, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/categorias', headers: op, estado, agoraMs: AGORA_MS })?.status]).toEqual(['TROCA_SENHA_OBRIGATORIA', 'ACESSO_NEGADO', 403]);
    const adm = adminPronto(estado);
    expect([autenticarAdmin(adm, estado, AGORA_MS).usuario?.id, paginarAdmin([1, 2], { page: 1, size: 51 }).falha?.status]).toEqual([U.admin, 400]);
    expect(paginarAdmin([1, 2, 3, 4, 5], new URLSearchParams('page=2&size=2'))).toEqual({ itens: [3, 4], page: 2, size: 2, total: 5 });
    expect([erroAdmin(400, 'VALIDACAO_ENTRADA', 'Erro', 'Detalhe').corpo.codigo, proximoUuidAdmin(estado).startsWith('90000000-0000-4000-8000-')]).toEqual(['VALIDACAO_ENTRADA', true]);
    const aud = registrarAuditoria(estado, { autorId: U.admin, entidade: 'TESTE', entidadeId: U.admin, acao: 'CRIAR', antes: null, depois: { ok: true } }, AGORA_MS);
    expect((estado as Estado & { auditoria?: unknown[] }).auditoria).toEqual([aud]);
  });

  it('gerencia categorias (2 niveis, unicidade case-insensitive entre irmas, bloqueio de exclusao incl. desativados)', () => {
    const estado = criarEstadoInicialMarco1(), adm = adminPronto(estado);
    const lista = req<S['ListaCategoriasAdminSaida']>({ metodo: 'GET', caminho: '/v1/admin/categorias', headers: adm, estado, agoraMs: AGORA_MS }), info = lista?.corpo.itens.find((c) => c.id === C.informatica);
    expect([lista?.status, info?.totalProdutos, info?.subcategorias.find((s) => s.id === SUB.notebooks)?.totalProdutos]).toEqual([200, 8, 3]);
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/categorias', headers: adm, corpo: { nome: 'Gamer', categoriaPaiId: SUB.notebooks }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/categorias', headers: adm, corpo: { nome: 'Orfa', categoriaPaiId: '00000000-0000-4000-8000-000000000099' }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/categorias', headers: adm, corpo: { nome: 'informática' }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual(['HIERARQUIA_CATEGORIA_INVALIDA', 404, 'CATEGORIA_DUPLICADA']);
    const sub1 = req<S['CategoriaAdminSaida']>({ metodo: 'POST', caminho: '/admin/categorias', headers: adm, corpo: { nome: 'Acessórios', categoriaPaiId: C.informatica, ordem: 5 }, estado, agoraMs: AGORA_MS });
    const sub2 = req<S['CategoriaAdminSaida']>({ metodo: 'POST', caminho: '/admin/categorias', headers: adm, corpo: { nome: 'Acessórios', categoriaPaiId: C.celulares, ordem: 3 }, estado, agoraMs: AGORA_MS });
    expect([sub1?.status, sub1?.corpo.nivel, sub1?.corpo.slug, sub2?.status, req<S['Problema']>({ metodo: 'POST', caminho: '/admin/categorias', headers: adm, corpo: { nome: 'acessórios', categoriaPaiId: C.informatica }, estado, agoraMs: AGORA_MS })?.status]).toEqual([201, 2, 'acessorios', 201, 409]);
    const edit = req<S['CategoriaAdminSaida']>({ metodo: 'PATCH', caminho: `/admin/categorias/${sub1!.corpo.id}`, headers: adm, corpo: { nome: 'Cabos e Adaptadores', ordem: 0 }, estado, agoraMs: AGORA_MS });
    expect([edit?.status, edit?.corpo.slug, edit?.corpo.ordem, req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/categorias/${sub1!.corpo.id}`, headers: adm, corpo: { nome: 'notebooks' }, estado, agoraMs: AGORA_MS })?.status, req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/categorias/${sub1!.corpo.id}`, headers: adm, corpo: {}, estado, agoraMs: AGORA_MS })?.status]).toEqual([200, 'cabos-e-adaptadores', 0, 409, 400]);
    const delPai = req<S['ProblemaCategoriaNaoVazia']>({ metodo: 'DELETE', caminho: `/admin/categorias/${C.informatica}`, headers: adm, estado, agoraMs: AGORA_MS });
    estado.produtos = estado.produtos.filter((p) => p.subcategoriaId !== SUB.notebooks || !p.ativo);
    const delDesat = req<S['ProblemaCategoriaNaoVazia']>({ metodo: 'DELETE', caminho: `/admin/categorias/${SUB.notebooks}`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([delPai?.status, delPai?.corpo.codigo, delPai?.corpo.totalSubcategorias, delPai?.corpo.totalProdutos, delDesat?.status, delDesat?.corpo.totalSubcategorias, delDesat?.corpo.totalProdutos]).toEqual([409, 'CATEGORIA_NAO_VAZIA', 4, 8, 409, 0, 1]);
    expect(req<null>({ metodo: 'DELETE', caminho: `/admin/categorias/${sub1!.corpo.id}`, headers: adm, estado, agoraMs: AGORA_MS })?.status).toBe(204);
    expect((estado as Estado & { auditoria?: Array<{ acao: string }> }).auditoria?.map((a) => a.acao)).toEqual(['CRIAR', 'CRIAR', 'ATUALIZAR', 'EXCLUIR']);
  });

  it('calcula painel com zero pedidos (ticketMedio === 0) e com pedidos/estornos/atrasados/ocorrencias + tratarRota', async () => {
    const estado = criarEstadoInicialMarco1(), adm = adminPronto(estado);
    const vazio = req<S['PainelAdminSaida']>({ metodo: 'GET', caminho: '/admin/painel', headers: adm, estado, agoraMs: AGORA_MS });
    expect([vazio?.status, vazio?.corpo.receitaDiaCentavos, vazio?.corpo.receitaMesCentavos, vazio?.corpo.ticketMedioMesCentavos, vazio?.corpo.totalPedidosAtrasados, vazio?.corpo.totalOcorrenciasAbertas, vazio?.corpo.pedidosPorStatus.length]).toEqual([200, 0, 0, 0, 0, 0, 6]);
    expect(vazio?.corpo.produtosAbaixoEstoqueMinimo.map((p) => p.id)).toEqual([P.hdExterno, P.ssdNvme, P.hubUsbC]);
    inserirPedido(estado, 100001, 'PAGO', 30000, '2026-11-30T14:00:00.000Z', [
      { id: '91000000-0000-4000-8000-000000000001', pagamentoId: '92000000-0000-4000-8000-000000000001', valorCentavos: 20000, status: 'CONCLUIDO', motivo: 'Cancelamento', concluidoEm: '2026-11-30T14:30:00.000Z', criadoEm: '2026-11-30T14:20:00.000Z' },
      { id: '91000000-0000-4000-8000-000000000002', pagamentoId: '92000000-0000-4000-8000-000000000002', valorCentavos: 10000, status: 'FALHOU', motivo: 'Erro', concluidoEm: null, criadoEm: '2026-11-30T14:25:00.000Z' },
    ]);
    const idAtr = inserirPedido(estado, 100002, 'PAGO', 50000, '2026-11-25T14:00:00.000Z');
    inserirPedido(estado, 100003, 'ENTREGUE', 90000, '2026-10-15T14:00:00.000Z');
    garantirEstadoLogistica(estado).ocorrencias.push({ id: '93000000-0000-4000-8000-000000000001', pedidoId: idAtr, numeroPedido: 100002, tipo: 'AVARIA', descricao: 'Avaria', status: 'ABERTA', abertaPorId: U.operador, abertaPorNome: 'Carlos', resolucao: null, observacaoResolucao: null, resolvidaPorId: null, resolvidaPorNome: null, resolvidaEm: null, criadoEm: '2026-11-30T14:00:00.000Z' });
    const cheio = req<S['PainelAdminSaida']>({ metodo: 'GET', caminho: '/admin/painel', headers: adm, estado, agoraMs: AGORA_MS });
    expect([cheio?.corpo.receitaDiaCentavos, cheio?.corpo.receitaMesCentavos, cheio?.corpo.ticketMedioMesCentavos, cheio?.corpo.totalPedidosAtrasados, cheio?.corpo.totalOcorrenciasAbertas, cheio?.corpo.pedidosPorStatus.find((x) => x.status === 'PAGO')?.quantidade]).toEqual([10000, 60000, 30000, 1, 1, 2]);
    const enviarJson = vi.fn(), enviarProblema = vi.fn(), writeHead = vi.fn(), end = vi.fn();
    const base = { req: { headers: adm }, res: { writeHead, end }, estado, url: new URL('http://127.0.0.1/admin/painel'), instance: '/admin/painel', correlationId: 'cid-1', enviarJson, enviarProblema, lerCorpoJson: vi.fn() };
    expect(await tratarRota({ ...base, metodo: 'GET', caminho: '/admin/produtos' })).toBe(false);
    expect(await tratarRota({ ...base, metodo: 'DELETE', caminho: `/admin/categorias/${C.informatica}` })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 409, expect.objectContaining({ codigo: 'CATEGORIA_NAO_VAZIA', totalSubcategorias: 3, totalProdutos: 8 }), 'cid-1', { 'Content-Type': 'application/problem+json' });
  });
});
