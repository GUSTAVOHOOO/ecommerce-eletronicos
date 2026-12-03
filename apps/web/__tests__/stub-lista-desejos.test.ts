import { describe, expect, it, vi } from 'vitest';
import type { components } from '@loja/contrato';
import { FIXTURE_IDS, criarEstadoInicialMarco1 } from '@/e2e/mocks/fixtures-marco1.mjs';
import { aplicarCenarioCarrinho, obterEstadoEstoque } from '@/e2e/mocks/stub-carrinho.mjs';
import { manipularListaDesejos, tratarRota } from '@/e2e/mocks/stub-m3-lista-desejos.mjs';

type S = components['schemas'];
type Estado = ReturnType<typeof criarEstadoInicialMarco1>;
const P = FIXTURE_IDS.produtos, U = FIXTURE_IDS.usuarios;
const chamar = <T>(args: Parameters<typeof manipularListaDesejos>[0]) => manipularListaDesejos(args) as { status: number; corpo: T } | null;

function auth(estado: Estado, usuarioId: string, tok: string) {
  estado.sessoes.set(`s-${tok}`, { id: `s-${tok}`, usuarioId, revogada: false });
  estado.accessTokens.set(tok, { sessaoId: `s-${tok}`, usuarioId, expiraEmMs: Date.now() + 60_000 });
  return { Authorization: `Bearer ${tok}` };
}

describe('stub-m3-lista-desejos', () => {
  it('adiciona sem reservar estoque, rejeita duplicata/inexistente e remove com isolamento', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), b = auth(estado, U.clienteB, 'b');
    const estoqueAntes = obterEstadoEstoque(estado).obter(P.notebookUltraSlim);
    const add = chamar<S['ItemListaDesejosSaida']>({ metodo: 'POST', caminho: '/v1/lista-desejos/itens', headers: a, corpo: { produtoId: P.notebookUltraSlim }, estado });
    expect([add?.status, add?.corpo.produtoId, add?.corpo.precoAtualCentavos, add?.corpo.produtoDesativado, add?.corpo.emEstoque]).toEqual([201, P.notebookUltraSlim, 349900, false, true]);
    expect(obterEstadoEstoque(estado).obter(P.notebookUltraSlim)).toBe(estoqueAntes);

    const dup = chamar<S['Problema']>({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: a, corpo: { produtoId: P.notebookUltraSlim }, estado });
    expect([dup?.status, dup?.corpo.codigo]).toEqual([409, 'ITEM_JA_NA_LISTA_DESEJOS']);
    const inx = chamar<S['Problema']>({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: a, corpo: { produtoId: '40000000-0000-4000-8000-999999999999' }, estado });
    expect([inx?.status, inx?.corpo.codigo]).toEqual([404, 'RECURSO_NAO_ENCONTRADO']);

    expect(chamar<S['ListaDesejosPaginadaSaida']>({ metodo: 'GET', caminho: '/lista-desejos', headers: b, estado })?.corpo.total).toBe(0);
    expect(chamar<S['Problema']>({ metodo: 'DELETE', caminho: `/lista-desejos/itens/${P.notebookUltraSlim}`, headers: b, estado })?.status).toBe(404);
    expect(chamar<null>({ metodo: 'DELETE', caminho: `/v1/lista-desejos/itens/${P.notebookUltraSlim}`, headers: a, estado })?.status).toBe(204);
    expect(chamar<S['Problema']>({ metodo: 'DELETE', caminho: `/lista-desejos/itens/${P.notebookUltraSlim}`, headers: a, estado })?.status).toBe(404);
  });

  it('reflete flags de produto desativado e esgotado via cenarios do carrinho', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a');
    chamar({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: a, corpo: { produtoId: P.hubUsbC }, estado });
    chamar({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: a, corpo: { produtoId: P.mouseOptico }, estado });
    aplicarCenarioCarrinho({ tipo: 'PRODUTO_DESATIVADO', produtoId: P.hubUsbC }, estado);
    aplicarCenarioCarrinho({ tipo: 'ESTOQUE_REDUZIDO', produtoId: P.mouseOptico, estoqueDisponivel: 0 }, estado);
    const res = chamar<S['ListaDesejosPaginadaSaida']>({ metodo: 'GET', caminho: '/v1/lista-desejos', headers: a, estado });
    const hub = res?.corpo.itens.find((i) => i.produtoId === P.hubUsbC);
    const mouse = res?.corpo.itens.find((i) => i.produtoId === P.mouseOptico);
    expect([res?.status, hub?.produtoDesativado, mouse?.produtoDesativado, mouse?.emEstoque]).toEqual([200, true, false, false]);
  });

  it('aplica teto de 100 itens, pagina resultados e libera vaga apos remocao', () => {
    const estado = criarEstadoInicialMarco1(), a = auth(estado, U.clienteA, 'a'), base = estado.produtos[0]!;
    const ids = Array.from({ length: 101 }, (_, i) => `41000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
    for (const id of ids) estado.produtos.push({ ...base, id, slug: `prod-${id.slice(-4)}`, promocao: null });
    for (let i = 0; i < 100; i += 1) {
      expect(chamar({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: a, corpo: { produtoId: ids[i] }, estado })?.status).toBe(201);
    }
    const limite = chamar<S['Problema']>({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: a, corpo: { produtoId: ids[100] }, estado });
    expect([limite?.status, limite?.corpo.codigo]).toEqual([409, 'LIMITE_LISTA_DESEJOS_ATINGIDO']);
    const pag2 = chamar<S['ListaDesejosPaginadaSaida']>({ metodo: 'GET', caminho: '/lista-desejos', query: new URLSearchParams({ page: '2', size: '40' }), headers: a, estado });
    expect([pag2?.status, pag2?.corpo.page, pag2?.corpo.size, pag2?.corpo.total, pag2?.corpo.itens.length]).toEqual([200, 2, 40, 100, 40]);
    expect(chamar({ metodo: 'DELETE', caminho: `/lista-desejos/itens/${ids[0]}`, headers: a, estado })?.status).toBe(204);
    expect(chamar({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: a, corpo: { produtoId: ids[100] }, estado })?.status).toBe(201);
  });

  it('retorna 401 sem token, 403 para nao cliente e integra tratarRota (201/204/false)', async () => {
    const estado = criarEstadoInicialMarco1(), op = auth(estado, U.operador, 'op'), a = auth(estado, U.clienteA, 'a');
    estado.usuarios.find((u) => u.id === U.admin)!.trocaSenhaObrigatoria = false;
    const adm = auth(estado, U.admin, 'adm');
    expect(chamar<S['Problema']>({ metodo: 'GET', caminho: '/lista-desejos', estado })?.status).toBe(401);
    expect(chamar<S['Problema']>({ metodo: 'POST', caminho: '/lista-desejos/itens', headers: op, corpo: { produtoId: P.hubUsbC }, estado })?.status).toBe(403);
    expect(chamar<S['Problema']>({ metodo: 'GET', caminho: '/lista-desejos', headers: adm, estado })?.status).toBe(403);
    expect(chamar<S['Problema']>({ metodo: 'DELETE', caminho: `/lista-desejos/itens/${P.hubUsbC}`, headers: op, estado })?.status).toBe(403);

    const enviarJson = vi.fn(), enviarProblema = vi.fn(), writeHead = vi.fn(), end = vi.fn();
    const baseArgs = { res: { writeHead, end }, estado, url: new URL('http://127.0.0.1/lista-desejos'), instance: '/lista-desejos', correlationId: 'cid-1', enviarJson, enviarProblema, lerCorpoJson: async () => ({ produtoId: P.hubUsbC }) };
    expect(await tratarRota({ ...baseArgs, req: { headers: a }, metodo: 'GET', caminho: '/produtos' })).toBe(false);
    expect(await tratarRota({ ...baseArgs, req: { headers: a }, metodo: 'POST', caminho: '/lista-desejos/itens' })).toBe(true);
    expect(enviarJson).toHaveBeenCalledWith(expect.anything(), 201, expect.objectContaining({ produtoId: P.hubUsbC }), 'cid-1');
    expect(await tratarRota({ ...baseArgs, req: { headers: a }, metodo: 'DELETE', caminho: `/lista-desejos/itens/${P.hubUsbC}` })).toBe(true);
    expect(writeHead).toHaveBeenCalledWith(204, { 'X-Correlation-Id': 'cid-1' });
    expect(end).toHaveBeenCalledOnce();
  });
});
