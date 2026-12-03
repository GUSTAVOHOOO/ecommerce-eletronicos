import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularCarrinho } from '@/e2e/mocks/stub-carrinho.mjs';
import { manipularListaDesejos } from '@/e2e/mocks/stub-m3-lista-desejos.mjs';
import { manipularAdminProdutos, tratarRota } from '@/e2e/mocks/stub-m4-produtos.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const U = FIXTURE_IDS.usuarios, C = FIXTURE_IDS.categorias, SUB = FIXTURE_IDS.subcategorias, P = FIXTURE_IDS.produtos, AGORA_MS = Date.UTC(2026, 10, 30, 15, 0, 0);
const req = <T>(args: Parameters<typeof manipularAdminProdutos>[0]) => manipularAdminProdutos(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string, o?: { expiraEmMs?: number; revogada?: boolean }) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: o?.revogada ?? false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: o?.expiraEmMs ?? Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const adminPronto = (e: Estado, tok = 'adm') => { const u = e.usuarios.find((x) => x.id === U.admin); if (u) u.trocaSenhaObrigatoria = false; return auth(e, U.admin, tok); };
const entrada = (extra: Record<string, unknown> = {}) => ({ nome: 'Placa de Vídeo RTX 5070', marca: 'VoltCore', descricao: 'GPU 12GB GDDR7.', precoCentavos: 399900, categoriaId: SUB.perifericos, pesoGramas: 1100, especificacoes: [{ nome: 'Memória', valor: '12 GB GDDR7', ordem: 1 }], ...extra });

describe('stub-m4-produtos', () => {
  it('enforca RBAC (401 ausente/expirado/revogado e 403 troca obrigatoria/cliente/operador)', () => {
    const estado = criarEstadoInicialMarco1(), admTroca = auth(estado, U.admin, 'adm-troca'), exp = auth(estado, U.admin, 'exp', { expiraEmMs: AGORA_MS - 1 }), rev = auth(estado, U.admin, 'rev', { revogada: true }), cli = auth(estado, U.clienteA, 'cli'), op = auth(estado, U.operador, 'op');
    expect([
      req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos', estado, agoraMs: AGORA_MS })?.status, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos', headers: exp, estado, agoraMs: AGORA_MS })?.corpo.codigo, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos', headers: rev, estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/produtos', headers: admTroca, corpo: entrada(), estado, agoraMs: AGORA_MS })?.corpo.codigo, req<S['Problema']>({ metodo: 'GET', caminho: `/admin/produtos/${P.notebookPro}`, headers: cli, estado, agoraMs: AGORA_MS })?.status, req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/desativacao`, headers: op, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual([401, 'NAO_AUTENTICADO', 'SESSAO_REVOGADA', 'TROCA_SENHA_OBRIGATORIA', 403, 'ACESSO_NEGADO']);
  });

  it('cria produto desativado com estoque 0, estoqueMinimo 5, slug unico e valida entrada/categoria/especificacoes', () => {
    const estado = criarEstadoInicialMarco1(), adm = adminPronto(estado), subInativa = estado.categorias[0]!.subcategorias[0]! as { id: string; ativo?: boolean };
    const p1 = req<S['ProdutoAdminSaida']>({ metodo: 'POST', caminho: '/v1/admin/produtos', headers: adm, corpo: entrada(), estado, agoraMs: AGORA_MS });
    const p2 = req<S['ProdutoAdminSaida']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada({ estoqueMinimo: 2, garantiaContratualMeses: 24 }), estado, agoraMs: AGORA_MS });
    expect([p1?.status, p1?.corpo.ativo, p1?.corpo.estoque, p1?.corpo.estoqueMinimo, p1?.corpo.abaixoEstoqueMinimo, p1?.corpo.garantiaContratualMeses, p1?.corpo.slug, p2?.corpo.slug, p2?.corpo.estoqueMinimo, p2?.corpo.garantiaContratualMeses]).toEqual([201, false, 0, 5, true, null, 'placa-de-video-rtx-5070', 'placa-de-video-rtx-5070-2', 2, 24]);
    subInativa.ativo = false;
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada({ ativo: true }), estado, agoraMs: AGORA_MS })?.status, req<S['Problema']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada({ precoCentavos: 0 }), estado, agoraMs: AGORA_MS })?.status, req<S['Problema']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada({ especificacoes: [{ nome: 'RAM', valor: '8GB' }, { nome: 'ram', valor: '16GB' }] }), estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada({ categoriaId: '00000000-0000-4000-8000-000000000099' }), estado, agoraMs: AGORA_MS })?.status, req<S['Problema']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada({ categoriaId: C.informatica }), estado, agoraMs: AGORA_MS })?.corpo.codigo, req<S['Problema']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada({ categoriaId: subInativa.id }), estado, agoraMs: AGORA_MS })?.status,
    ]).toEqual([400, 400, 400, 404, 'HIERARQUIA_CATEGORIA_INVALIDA', 422]);
  });

  it('detalha, atualiza preservando historico e audita, bloqueia ativacao sem imagem ou categoria inativa e desativa logicamente', () => {
    const estado = criarEstadoInicialMarco1(), adm = adminPronto(estado), cli = auth(estado, U.clienteA, 'cli-a');
    const criado = req<S['ProdutoAdminSaida']>({ metodo: 'POST', caminho: '/admin/produtos', headers: adm, corpo: entrada(), estado, agoraMs: AGORA_MS })!.corpo;
    const det = req<S['ProdutoAdminSaida']>({ metodo: 'GET', caminho: `/admin/produtos/${criado.id}`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([det?.status, det?.corpo.id, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos/invalido', headers: adm, estado })?.status, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos/00000000-0000-4000-8000-000000000099', headers: adm, estado })?.status]).toEqual([200, criado.id, 400, 404]);
    const semImg = req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${criado.id}/ativacao`, headers: adm, estado, agoraMs: AGORA_MS });
    estado.produtos.find((p) => p.id === criado.id)!.imagens.push({ id: '50000000-0000-4000-8000-000000000099', url: '/imagens/50000000-0000-4000-8000-000000000099.webp', arquivo: '50000000-0000-4000-8000-000000000099.webp', ordem: 1, principal: true, larguraPx: 800, alturaPx: 800 });
    const subPerif = estado.categorias[0]!.subcategorias.find((s) => s.id === SUB.perifericos)! as { id: string; ativo?: boolean };
    subPerif.ativo = false;
    const catInativa = req<S['Problema']>({ metodo: 'POST', caminho: `/admin/produtos/${criado.id}/ativacao`, headers: adm, estado, agoraMs: AGORA_MS });
    subPerif.ativo = true;
    const ativado = req<S['ProdutoAdminSaida']>({ metodo: 'POST', caminho: `/admin/produtos/${criado.id}/ativacao`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([semImg?.status, semImg?.corpo.codigo, catInativa?.status, catInativa?.corpo.codigo, ativado?.status, ativado?.corpo.ativo]).toEqual([409, 'PRODUTO_SEM_IMAGEM', 409, 'HIERARQUIA_CATEGORIA_INVALIDA', 200, true]);
    const pedidos = ((estado as Estado & { pedidos?: Map<string, { pedido: { itens: Array<{ precoUnitarioCentavos: number }> } }> }).pedidos ??= new Map());
    pedidos.set('ped-1', { pedido: { itens: [{ precoUnitarioCentavos: 449900 }] } });
    const edit = req<S['ProdutoAdminSaida']>({ metodo: 'PATCH', caminho: `/admin/produtos/${P.notebookPro}`, headers: adm, corpo: { precoCentavos: 429900, estoqueMinimo: 20 }, estado, agoraMs: AGORA_MS + 1000 });
    expect([edit?.status, edit?.corpo.precoCentavos, edit?.corpo.abaixoEstoqueMinimo, pedidos.get('ped-1')?.pedido.itens[0]?.precoUnitarioCentavos, req<S['Problema']>({ metodo: 'PATCH', caminho: `/admin/produtos/${P.notebookPro}`, headers: adm, corpo: {}, estado })?.status]).toEqual([200, 429900, true, 449900, 400]);
    manipularCarrinho({ metodo: 'POST', caminho: '/carrinho/itens', headers: cli, corpo: { produtoId: P.notebookPro, quantidade: 1 }, estado, agoraMs: AGORA_MS });
    manipularListaDesejos({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: cli, corpo: { produtoId: P.notebookPro }, estado, agoraMs: AGORA_MS });
    const desat = req<S['ProdutoAdminSaida']>({ metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/desativacao`, headers: adm, estado, agoraMs: AGORA_MS + 2000 });
    const car = manipularCarrinho({ metodo: 'GET', caminho: '/carrinho', headers: cli, estado, agoraMs: AGORA_MS + 2000 }) as unknown as { corpo: S['CarrinhoSaida'] };
    const addDesat = manipularCarrinho({ metodo: 'POST', caminho: '/carrinho/itens', headers: cli, corpo: { produtoId: P.notebookPro, quantidade: 1 }, estado, agoraMs: AGORA_MS + 2000 }) as unknown as { status: number; corpo: S['Problema'] };
    const wish = manipularListaDesejos({ metodo: 'GET', caminho: '/lista-desejos', headers: cli, estado, agoraMs: AGORA_MS + 2000 }) as unknown as { corpo: S['ListaDesejosPaginadaSaida'] };
    expect([desat?.status, desat?.corpo.ativo, estado.produtos.some((p) => p.id === P.notebookPro), car.corpo.itens[0]?.produtoDesativado, addDesat.status, addDesat.corpo.codigo, wish.corpo.itens[0]?.produtoDesativado]).toEqual([200, false, true, true, 409, 'PRODUTO_INDISPONIVEL', true]);
    expect((estado as Estado & { auditoria?: Array<{ acao: string }> }).auditoria?.map((a) => a.acao)).toEqual(['CRIAR', 'ATIVAR', 'ATUALIZAR', 'DESATIVAR']);
  });

  it('filtra (q/busca, categoriaId, ativo, abaixoEstoqueMinimo), pagina e roteia via tratarRota sem interceptar imagens', async () => {
    const estado = criarEstadoInicialMarco1(), adm = adminPronto(estado);
    const porQ = req<S['ProdutosAdminPaginadosSaida']>({ metodo: 'GET', caminho: '/admin/produtos?q=eletronico', headers: adm, estado, agoraMs: AGORA_MS });
    const porCat = req<S['ProdutosAdminPaginadosSaida']>({ metodo: 'GET', caminho: '/admin/produtos', query: { categoriaId: SUB.notebooks, ativo: false }, headers: adm, estado, agoraMs: AGORA_MS });
    const baixo = req<S['ProdutosAdminPaginadosSaida']>({ metodo: 'GET', caminho: '/admin/produtos', query: new URLSearchParams('abaixoEstoqueMinimo=true&ativo=true&page=1&size=2'), headers: adm, estado, agoraMs: AGORA_MS });
    expect([porQ?.corpo.itens.map((p) => p.id), porCat?.corpo.itens.map((p) => p.id), baixo?.corpo.total, baixo?.corpo.itens.length, req<S['Problema']>({ metodo: 'GET', caminho: '/admin/produtos?ativo=talvez', headers: adm, estado })?.status]).toEqual([[P.notebookPro], [P.notebookLegado], 3, 2, 400]);
    const enviarJson = vi.fn(), enviarProblema = vi.fn(), lerCorpoJson = vi.fn().mockRejectedValue(new SyntaxError('JSON inválido'));
    const base = { req: { headers: adm }, res: {}, estado, url: new URL('http://127.0.0.1/admin/produtos?q=SoundGrid'), instance: '/admin/produtos', correlationId: 'cid-2', enviarJson, enviarProblema, lerCorpoJson };
    expect([await tratarRota({ ...base, metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/imagens` }), await tratarRota({ ...base, metodo: 'GET', caminho: '/admin/produtos' }), await tratarRota({ ...base, metodo: 'POST', caminho: '/admin/produtos' })]).toEqual([false, true, true]);
    expect([enviarJson.mock.calls[0]?.[1], enviarJson.mock.calls[0]?.[2]?.total, enviarProblema.mock.calls[0]?.[1]?.status, enviarProblema.mock.calls[0]?.[1]?.codigo]).toEqual([200, 2, 400, 'VALIDACAO_ENTRADA']);
  });
});
