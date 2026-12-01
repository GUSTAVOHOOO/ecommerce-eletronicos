// Stub stateful das rotas /lista-desejos* (Marco 3: UC-CAR-02, RN-CAR-06, RN-CAR-07, RN-CAT-08, D-34).
import { obterEstadoEstoque } from './stub-carrinho.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITE_ITENS = 100;
const erro = (status, codigo, title, detail, erros = []) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros } });
const proximoUuid = (e) => `90000000-0000-4000-8000-${(e.sequencia++).toString(16).padStart(12, '0')}`;
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semExtras = (o, s) => Boolean(o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => s.has(k)));
const normalizarRota = (c) => (c === '/v1' ? '/' : c.startsWith('/v1/') ? c.slice(3) : c);
const acharProd = (e, id) => e.produtos.find((p) => p.id === id);
const precoVigente = (p, ms) => (p.promocao && ms >= Date.parse(p.promocao.inicioEm) && ms <= Date.parse(p.promocao.fimEm)
  ? p.promocao.precoPromocionalCentavos : p.precoOriginalCentavos);

export const garantirEstadoListaDesejos = (e) => ((e.listasDesejos ??= new Map()), e);

function autenticarCliente(headers, estado, ms) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || ms >= reg.expiraEmMs) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erro(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const u = estado.usuarios.find((x) => x.id === reg.usuarioId && x.ativo);
  if (!u) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') };
  if (u.trocaSenhaObrigatoria) return { falha: erro(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') };
  if (u.papel !== 'CLIENTE') return { falha: erro(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a clientes.') };
  return { usuario: u };
}

function serializarItem(estado, item, agoraMs) {
  const prod = acharProd(estado, item.produtoId);
  const img = prod?.imagens?.find((i) => i.principal) ?? prod?.imagens?.[0] ?? null;
  return {
    id: item.id,
    produtoId: item.produtoId,
    produtoNome: prod?.nome ?? 'Produto indisponível',
    produtoSlug: prod?.slug ?? 'produto-indisponivel',
    imagemPrincipalUrl: img?.url ?? null,
    precoAtualCentavos: prod ? precoVigente(prod, agoraMs) : 1,
    produtoDesativado: !prod?.ativo,
    emEstoque: obterEstadoEstoque(estado).obter(item.produtoId) > 0,
    adicionadoEm: item.adicionadoEm,
  };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularListaDesejos({ metodo, caminho, query = new URLSearchParams(), headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const rota = normalizarRota(caminho);
  if (rota !== '/lista-desejos' && !rota.startsWith('/lista-desejos/')) return null;
  garantirEstadoListaDesejos(estado);

  if (metodo === 'GET' && rota === '/lista-desejos') {
    const auth = autenticarCliente(headers, estado, agoraMs);
    if (auth.falha) return auth.falha;
    const pRaw = query.get('page'), sRaw = query.get('size');
    const page = pRaw === null ? 1 : /^\d+$/.test(pRaw) ? Number(pRaw) : NaN;
    const size = sRaw === null ? 20 : /^\d+$/.test(sRaw) ? Number(sRaw) : NaN;
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(size) || size < 1 || size > 50) {
      return erro(400, 'VALIDACAO_ENTRADA', 'Parâmetros inválidos', 'Informe page >= 1 e size entre 1 e 50.');
    }
    const lista = estado.listasDesejos.get(auth.usuario.id) ?? [];
    const inicio = (page - 1) * size;
    return { status: 200, corpo: { itens: lista.slice(inicio, inicio + size).map((it) => serializarItem(estado, it, agoraMs)), page, size, total: lista.length } };
  }

  if (metodo === 'POST' && rota === '/lista-desejos/itens') {
    const auth = autenticarCliente(headers, estado, agoraMs);
    if (auth.falha) return auth.falha;
    if (!semExtras(corpo, new Set(['produtoId'])) || typeof corpo?.produtoId !== 'string' || !UUID_RE.test(corpo.produtoId)) {
      return erro(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe um produtoId UUID válido.');
    }
    const prod = acharProd(estado, corpo.produtoId);
    if (!prod) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado', 'Produto inexistente.');
    let lista = estado.listasDesejos.get(auth.usuario.id);
    if (!lista) { lista = []; estado.listasDesejos.set(auth.usuario.id, lista); }
    if (lista.some((i) => i.produtoId === prod.id)) {
      return erro(409, 'ITEM_JA_NA_LISTA_DESEJOS', 'Produto já na Lista de Desejos', 'Este produto já está na sua Lista de Desejos.');
    }
    if (lista.length >= LIMITE_ITENS) {
      return erro(409, 'LIMITE_LISTA_DESEJOS_ATINGIDO', 'Limite atingido', 'A Lista de Desejos já atingiu o limite de 100 produtos.');
    }
    const item = { id: proximoUuid(estado), produtoId: prod.id, adicionadoEm: new Date(agoraMs).toISOString() };
    lista.unshift(item);
    return { status: 201, corpo: serializarItem(estado, item, agoraMs) };
  }

  const m = metodo === 'DELETE' ? rota.match(/^\/lista-desejos\/itens\/([^/]+)$/) : null;
  if (!m) return null;
  const auth = autenticarCliente(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  const produtoId = decodeURIComponent(m[1]);
  if (!UUID_RE.test(produtoId)) return erro(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'produtoId deve ser um UUID válido.');
  const lista = estado.listasDesejos.get(auth.usuario.id);
  const idx = lista ? lista.findIndex((i) => i.produtoId === produtoId) : -1;
  if (idx === -1) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Item não encontrado', 'Produto não está na sua Lista de Desejos.');
  lista.splice(idx, 1);
  return { status: 204, corpo: null };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const rota = normalizarRota(caminho);
  if (rota !== '/lista-desejos' && !rota.startsWith('/lista-desejos/')) return false;
  let corpo = null;
  if (metodo === 'POST') {
    try { corpo = await lerCorpoJson(req); } catch (e) {
      enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId });
      return true;
    }
  }
  const saida = manipularListaDesejos({ metodo, caminho, query: url?.searchParams ?? new URLSearchParams(), headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else if (saida.status === 204) { res.writeHead(204, { 'X-Correlation-Id': correlationId }); res.end(); }
  else enviarJson(res, saida.status, saida.corpo, correlationId);
  return true;
}
