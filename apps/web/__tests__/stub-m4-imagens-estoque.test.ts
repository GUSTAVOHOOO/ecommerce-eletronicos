import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, WEBP_MINIMO_BUFFER, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { manipularAdminImagensEstoque, tratarRota } from '@/e2e/mocks/stub-m4-imagens-estoque.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1> & { movimentacoesEstoque?: S['MovimentacaoEstoqueSaida'][]; notificacoes?: Array<{ usuarioId: string; notificacao: S['NotificacaoSaida'] }> };
const U = FIXTURE_IDS.usuarios, P = FIXTURE_IDS.produtos, IMG = FIXTURE_IDS.imagens, AGORA_MS = Date.UTC(2026, 10, 30, 15, 0, 0), B = '----M4TestBoundary';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]), PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const req = <T>(args: Parameters<typeof manipularAdminImagensEstoque>[0]) => manipularAdminImagensEstoque(args) as { status: number; corpo: T } | null;
const auth = (e: Estado, uid: string, tok: string) => (e.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId: uid, revogada: false }), e.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId: uid, expiraEmMs: Math.max(AGORA_MS, Date.now()) + 3600_000 }), { authorization: `Bearer ${tok}` });
const admin = (e: Estado, tok = 'adm') => { const u = e.usuarios.find((x) => x.id === U.admin); if (u) u.trocaSenhaObrigatoria = false; return auth(e, U.admin, tok); };
const mp = (dados: Buffer | string, ct = 'image/png', extras: Record<string, string> = {}) => {
  const b: Buffer[] = [Buffer.from(`--${B}\r\nContent-Disposition: form-data; name="arquivo"; filename="f.bin"\r\nContent-Type: ${ct}\r\n\r\n`, 'latin1'), Buffer.isBuffer(dados) ? dados : Buffer.from(dados, 'utf8'), Buffer.from('\r\n', 'latin1')];
  for (const [k, v] of Object.entries(extras)) b.push(Buffer.from(`--${B}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`, 'utf8'));
  return { headers: { 'content-type': `multipart/form-data; boundary=${B}` }, corpo: Buffer.concat([...b, Buffer.from(`--${B}--\r\n`, 'latin1')]) };
};

describe('stub-m4-imagens-estoque', () => {
  it('valida RBAC, magic bytes JPEG/PNG/WebP, SVG 400, > 5 MB 413 e teto de 8 imagens', () => {
    const estado = criarEstadoInicialMarco1() as Estado, cli = auth(estado, U.clienteA, 'cli'), adm = admin(estado), url = `/v1/admin/produtos/${P.notebookPro}/imagens`;
    expect([req<S['Problema']>({ metodo: 'POST', caminho: url, headers: cli, corpo: '', estado, agoraMs: AGORA_MS })?.status, req({ metodo: 'GET', caminho: `/admin/produtos/${P.notebookPro}`, headers: adm, estado, agoraMs: AGORA_MS })]).toEqual([403, null]);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', pSvg = mp(svg, 'image/svg+xml'), pSpoof = mp(svg, 'image/png'), pG = mp(Buffer.concat([PNG, Buffer.alloc(5_242_881 - PNG.length)]), 'image/png');
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pSvg.headers }, corpo: pSvg.corpo.toString('latin1'), estado, agoraMs: AGORA_MS })?.corpo.codigo,
      req<S['Problema']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pSpoof.headers }, corpo: pSpoof.corpo, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pG.headers }, corpo: pG.corpo, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pG.headers }, corpo: pG.corpo, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual(['ARQUIVO_IMAGEM_INVALIDO', 400, 413, 'ARQUIVO_MUITO_GRANDE']);
    const pJ = mp(JPEG, 'image/jpeg'), pP = mp(PNG, 'image/png', { principal: 'true' }), pW = mp(WEBP_MINIMO_BUFFER, 'image/webp');
    const rJ = req<S['ImagemProdutoSaida']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pJ.headers }, corpo: pJ.corpo, estado, agoraMs: AGORA_MS }), rP = req<S['ImagemProdutoSaida']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pP.headers }, corpo: pP.corpo, estado, agoraMs: AGORA_MS }), rW = req<S['ImagemProdutoSaida']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pW.headers }, corpo: pW.corpo, estado, agoraMs: AGORA_MS });
    expect([rJ?.status, rP?.status, rP?.corpo.principal, rW?.status, /^\/imagens\/[0-9a-f-]{36}\.webp$/.test(rW?.corpo.url ?? ''), estado.imagensDisponiveis.has(rW!.corpo.arquivo)]).toEqual([201, 201, true, 201, true, true]);
    for (let i = 0; i < 4; i += 1) expect(req<S['ImagemProdutoSaida']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pW.headers }, corpo: pW.corpo, estado, agoraMs: AGORA_MS })?.status).toBe(201);
    const r9 = req<S['Problema']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pW.headers }, corpo: pW.corpo, estado, agoraMs: AGORA_MS });
    expect([r9?.status, r9?.corpo.codigo]).toEqual([409, 'LIMITE_IMAGENS_ATINGIDO']);
  });

  it('reordena imagens e bloqueia remocao da ultima imagem apenas de produto ativo (RN-CAT-05)', () => {
    const estado = criarEstadoInicialMarco1() as Estado, adm = admin(estado), url = `/admin/produtos/${P.notebookPro}/imagens`, pP = mp(PNG, 'image/png');
    const nova = req<S['ImagemProdutoSaida']>({ metodo: 'POST', caminho: url, headers: { ...adm, ...pP.headers }, corpo: pP.corpo, estado, agoraMs: AGORA_MS })!.corpo;
    const reord = req<S['ListaImagensProdutoSaida']>({ metodo: 'PATCH', caminho: url, headers: adm, corpo: { imagens: [{ imagemId: nova.id, ordem: 1, principal: true }, { imagemId: IMG.p1, ordem: 2, principal: false }] }, estado, agoraMs: AGORA_MS });
    expect([reord?.status, reord?.corpo.itens.map((i) => i.id), reord?.corpo.itens[0]?.principal, req<S['Problema']>({ metodo: 'PATCH', caminho: url, headers: adm, corpo: { imagens: [{ imagemId: nova.id, ordem: 1, principal: false }, { imagemId: IMG.p1, ordem: 2, principal: false }] }, estado, agoraMs: AGORA_MS })?.status]).toEqual([200, [nova.id, IMG.p1], true, 400]);
    expect(req<null>({ metodo: 'DELETE', caminho: `${url}/${nova.id}`, headers: adm, estado, agoraMs: AGORA_MS })?.status).toBe(204);
    expect([estado.imagensDisponiveis.has(nova.arquivo), estado.produtos.find((p) => p.id === P.notebookPro)?.imagens[0]?.principal]).toEqual([false, true]);
    const bloq = req<S['Problema']>({ metodo: 'DELETE', caminho: `${url}/${IMG.p1}`, headers: adm, estado, agoraMs: AGORA_MS });
    expect([bloq?.status, bloq?.corpo.codigo, req<null>({ metodo: 'DELETE', caminho: `/admin/produtos/${P.notebookLegado}/imagens/${IMG.p14}`, headers: adm, estado, agoraMs: AGORA_MS })?.status]).toEqual([409, 'ULTIMA_IMAGEM_PRODUTO_ATIVO', 204]);
  });

  it('registra ledger imutavel, exige motivo, bloqueia saldo negativo e dispara notificacao unica ao cruzar estoque minimo', () => {
    const estado = criarEstadoInicialMarco1() as Estado, adm = admin(estado), url = `/admin/produtos/${P.notebookUltraSlim}/movimentacoes-estoque`;
    expect([
      req<S['Problema']>({ metodo: 'POST', caminho: url, headers: adm, corpo: { tipo: 'AJUSTE', quantidade: -1, motivo: '  ' }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: url, headers: adm, corpo: { tipo: 'ENTRADA', quantidade: -2, motivo: 'Erro entrada' }, estado, agoraMs: AGORA_MS })?.status,
      req<S['Problema']>({ metodo: 'POST', caminho: url, headers: adm, corpo: { tipo: 'AJUSTE', quantidade: -9, motivo: 'Avaria total' }, estado, agoraMs: AGORA_MS })?.corpo.codigo,
    ]).toEqual([400, 400, 'ESTOQUE_INSUFICIENTE']);
    const c1 = req<S['MovimentacaoEstoqueSaida']>({ metodo: 'POST', caminho: url, headers: adm, corpo: { tipo: 'AJUSTE', quantidade: -3, motivo: 'Inventário físico' }, estado, agoraMs: AGORA_MS });
    const c2 = req<S['MovimentacaoEstoqueSaida']>({ metodo: 'POST', caminho: url, headers: adm, corpo: { tipo: 'AJUSTE', quantidade: -2, motivo: 'Avaria em lote' }, estado, agoraMs: AGORA_MS + 1000 });
    const n1 = (estado.notificacoes ?? []).filter((n) => n.usuarioId === U.admin && n.notificacao.tipo === 'ESTOQUE_MINIMO');
    expect([c1?.status, c1?.corpo.estoqueResultante, c2?.corpo.estoqueResultante, n1.length, n1[0]?.notificacao.produtoId, Object.isFrozen(estado.movimentacoesEstoque?.[0])]).toEqual([201, 5, 3, 1, P.notebookUltraSlim, true]);
    req<S['MovimentacaoEstoqueSaida']>({ metodo: 'POST', caminho: url, headers: adm, corpo: { tipo: 'ENTRADA', quantidade: 5, motivo: 'NF compra 123' }, estado, agoraMs: AGORA_MS + 2000 });
    req<S['MovimentacaoEstoqueSaida']>({ metodo: 'POST', caminho: url, headers: adm, corpo: { tipo: 'AJUSTE', quantidade: -4, motivo: 'Nova saída ajuste' }, estado, agoraMs: AGORA_MS + 3000 });
    const n2 = (estado.notificacoes ?? []).filter((n) => n.usuarioId === U.admin && n.notificacao.tipo === 'ESTOQUE_MINIMO'), pag = req<S['MovimentacoesEstoquePaginadasSaida']>({ metodo: 'GET', caminho: `${url}?page=1&size=2`, headers: adm, estado, agoraMs: AGORA_MS + 4000 });
    expect([n2.length, pag?.status, pag?.corpo.estoqueAtual, pag?.corpo.estoqueMinimo, pag?.corpo.total, pag?.corpo.itens.length, pag?.corpo.itens[0]?.motivo]).toEqual([2, 200, 4, 5, 4, 2, 'Nova saída ajuste']);
  });

  it('atende rotas HTTP via tratarRota incluindo stream multipart e limite 413', async () => {
    const estado = criarEstadoInicialMarco1() as Estado, adm = admin(estado), enviarJson = vi.fn(), enviarProblema = vi.fn(), writeHead = vi.fn(), end = vi.fn(), pJ = mp(JPEG, 'image/jpeg');
    const base = { res: { writeHead, end }, estado, url: new URL(`http://127.0.0.1/admin/produtos/${P.notebookPro}/imagens`), instance: `/admin/produtos/${P.notebookPro}/imagens`, correlationId: 'cid-m4-05', enviarJson, enviarProblema, lerCorpoJson: vi.fn() };
    expect(await tratarRota({ ...base, req: { headers: adm }, metodo: 'GET', caminho: '/admin/produtos' })).toBe(false);
    expect(await tratarRota({ ...base, req: Object.assign(Readable.from([pJ.corpo]), { headers: { ...adm, ...pJ.headers } }), metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/imagens` })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 201, expect.objectContaining({ ordem: 2 }), 'cid-m4-05', {});
    expect(await tratarRota({ ...base, req: Object.assign(Readable.from([Buffer.alloc(5_600_000)]), { headers: { ...adm, ...pJ.headers } }), metodo: 'POST', caminho: `/admin/produtos/${P.notebookPro}/imagens` })).toBe(true);
    expect(enviarProblema).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 413, codigo: 'ARQUIVO_MUITO_GRANDE' }));
  });
});
