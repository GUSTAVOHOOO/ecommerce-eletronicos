// Stub stateful Admin: helpers compartilhados (M4), Categorias e Painel (UC-ADM-01, UC-ADM-11, RN-CAT-01..04, D-28, D-65, RF-ADM-14).
import { garantirEstadoLogistica, pedidoAtrasado } from './stub-m3-logistica.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, INT_POS_RE = /^[1-9][0-9]*$/;
const STATUS_PEDIDO = ['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO'];
const CHAVES_CRIAR = new Set(['nome', 'categoriaPaiId', 'ordem']), CHAVES_ATUALIZAR = new Set(['nome', 'ordem']), CHAVES_PROB = new Set(['status', 'codigo', 'title', 'detail', 'erros']);
const FMT_DATA_SP = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semV1 = (c) => { const i = c.indexOf('?'), p = i === -1 ? c : c.slice(0, i); return p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p; };
const gerarSlug = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'categoria';
const partesSp = (ms) => { const p = Object.fromEntries(FMT_DATA_SP.formatToParts(ms).map((x) => [x.type, Number(x.value)])); return { year: p.year, month: p.month, day: p.day }; };
const ordenarCat = (a, b) => a.ordem - b.ordem || a.id.localeCompare(b.id);
const validarObj = (c, set) => (!c || typeof c !== 'object' || Array.isArray(c) ? [{ campo: '<raiz>', mensagem: 'Corpo JSON deve ser um objeto.' }] : Object.keys(c).filter((k) => !set.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` })));

/** @param {number} status @param {string} codigo @param {string} title @param {string} detail @param {Array<{ campo: string, mensagem: string }>} [erros] @param {Record<string, unknown>} [extras] */
export const erroAdmin = (status, codigo, title, detail, erros = [], extras = {}) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros, ...extras } });
/** @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado */
export const proximoUuidAdmin = (estado) => `90000000-0000-4000-8000-${(estado.sequencia++).toString(16).padStart(12, '0')}`;

/** @param {Record<string, string>} headers @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {number} [agoraMs] */
export function autenticarAdmin(headers, estado, agoraMs = Date.now()) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erroAdmin(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || agoraMs >= reg.expiraEmMs) return { falha: erroAdmin(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erroAdmin(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const usuario = estado.usuarios.find((u) => u.id === reg.usuarioId && u.ativo);
  return !usuario ? { falha: erroAdmin(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') }
    : usuario.trocaSenhaObrigatoria ? { falha: erroAdmin(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') }
      : usuario.papel !== 'ADMINISTRADOR' ? { falha: erroAdmin(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a administradores.') } : { usuario };
}

/** @template T @param {T[]} lista @param {URLSearchParams | Record<string, unknown> | undefined} params */
export function paginarAdmin(lista, params) {
  const ler = (k) => (params instanceof URLSearchParams ? params.get(k) : params?.[k] == null ? null : String(params[k]));
  const pRaw = ler('page'), sRaw = ler('size');
  if ((pRaw !== null && !INT_POS_RE.test(pRaw)) || (sRaw !== null && !INT_POS_RE.test(sRaw))) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'Informe page >= 1 e size entre 1 e 50.') };
  const page = pRaw === null ? 1 : Number(pRaw), size = sRaw === null ? 20 : Number(sRaw);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(size) || size < 1 || size > 50) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'Informe page >= 1 e size entre 1 e 50.') };
  return { itens: lista.slice((page - 1) * size, page * size), page, size, total: lista.length };
}

/** @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {{ autorId: string, entidade: string, entidadeId: string, acao: string, antes?: unknown, depois?: unknown }} reg @param {number} [agoraMs] */
export function registrarAuditoria(estado, { autorId, entidade, entidadeId, acao, antes = null, depois = null }, agoraMs = Date.now()) {
  const alvo = /** @type {typeof estado & { auditoria?: Array<Record<string, unknown>> }} */ (estado);
  const item = Object.freeze({ id: proximoUuidAdmin(estado), autorId, entidade, entidadeId, acao, antes, depois, criadoEm: new Date(agoraMs).toISOString() });
  (alvo.auditoria ??= []).push(item);
  return item;
}

const contarSub = (e, id) => e.produtos.filter((p) => p.subcategoriaId === id || p.categoriaId === id).length;
const contarCat = (e, c) => { const sIds = new Set(c.subcategorias.map((s) => s.id)); return e.produtos.filter((p) => p.categoriaId === c.id || sIds.has(p.subcategoriaId) || sIds.has(p.categoriaId)).length; };
const serSub = (e, paiId, s) => ({ id: s.id, categoriaPaiId: paiId, nivel: 2, nome: s.nome, slug: s.slug, ordem: s.ordem, totalProdutos: contarSub(e, s.id) });
const serCat = (e, c) => ({ id: c.id, categoriaPaiId: null, nivel: 1, nome: c.nome, slug: c.slug, ordem: c.ordem, totalProdutos: contarCat(e, c), subcategorias: [...c.subcategorias].sort(ordenarCat).map((s) => serSub(e, c.id, s)) });
const serLoc = (e, loc) => (loc.nivel === 1 ? serCat(e, loc.item) : { ...serSub(e, loc.pai.id, loc.item), subcategorias: [] });
const dupIrma = (irmas, nome, slug, ignorarId = null) => irmas.some((x) => x.id !== ignorarId && (x.nome.trim().toLowerCase() === nome.toLowerCase() || x.slug === slug));
function localizarCat(e, id) {
  for (let i = 0; i < e.categorias.length; i += 1) {
    const c = e.categorias[i];
    if (c.id === id) return { nivel: 1, item: c, pai: null, irmas: e.categorias, idx: i };
    const j = c.subcategorias.findIndex((s) => s.id === id);
    if (j !== -1) return { nivel: 2, item: c.subcategorias[j], pai: c, irmas: c.subcategorias, idx: j };
  }
  return null;
}

function montarPainel(estado, agoraMs) {
  garantirEstadoLogistica(estado);
  const hoje = partesSp(agoraMs), contagem = Object.fromEntries(STATUS_PEDIDO.map((s) => [s, 0]));
  const pedidos = estado.pedidos instanceof Map ? [...estado.pedidos.values()].map((r) => r.pedido) : [];
  let receitaDiaCentavos = 0, receitaMesCentavos = 0, qtdPagosMes = 0, totalPedidosAtrasados = 0;
  const somarPeriodo = (iso, delta, contarPago) => {
    const ms = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(ms)) return;
    const dt = partesSp(ms);
    if (dt.year === hoje.year && dt.month === hoje.month) { receitaMesCentavos += delta; if (contarPago) qtdPagosMes += 1; if (dt.day === hoje.day) receitaDiaCentavos += delta; }
  };
  for (const p of pedidos) {
    if (p.status in contagem) contagem[p.status] += 1;
    if (pedidoAtrasado(p, agoraMs)) totalPedidosAtrasados += 1;
    somarPeriodo(p.pagoEm, p.totalCentavos, true);
    for (const est of p.estornos ?? []) if (est.status !== 'FALHOU') somarPeriodo(est.concluidoEm ?? est.criadoEm, -est.valorCentavos, false);
  }
  const ticketMedioMesCentavos = qtdPagosMes === 0 ? 0 : Math.max(0, Math.round(receitaMesCentavos / qtdPagosMes));
  const produtosAbaixoEstoqueMinimo = estado.produtos.filter((p) => p.ativo && (p.estoqueDisponivel ?? 0) <= (p.estoqueMinimo ?? 5))
    .map((p) => ({ id: p.id, nome: p.nome, estoque: p.estoqueDisponivel ?? 0, estoqueMinimo: p.estoqueMinimo ?? 5 })).sort((a, b) => a.estoque - b.estoque || a.nome.localeCompare(b.nome));
  return { status: 200, corpo: { receitaDiaCentavos, receitaMesCentavos, ticketMedioMesCentavos, pedidosPorStatus: STATUS_PEDIDO.map((status) => ({ status, quantidade: contagem[status] })), produtosAbaixoEstoqueMinimo, totalPedidosAtrasados, totalOcorrenciasAbertas: estado.ocorrencias.filter((o) => o.status === 'ABERTA').length } };
}

function validarCamposCat(corpo, permitirPai) {
  const erros = validarObj(corpo, permitirPai ? CHAVES_CRIAR : CHAVES_ATUALIZAR);
  if (erros.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos inválidos na categoria.', erros) };
  const temNome = corpo.nome !== undefined, temOrdem = corpo.ordem !== undefined;
  if (!permitirPai && !temNome && !temOrdem) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe ao menos nome ou ordem.') };
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '', paiId = permitirPai ? (corpo.categoriaPaiId ?? null) : null, ordem = temOrdem ? corpo.ordem : 0;
  if ((permitirPai || temNome) && (typeof corpo.nome !== 'string' || nome.length < 2 || nome.length > 80)) erros.push({ campo: 'nome', mensagem: 'Nome deve ter entre 2 e 80 caracteres.' });
  if (permitirPai && paiId !== null && (typeof paiId !== 'string' || !UUID_RE.test(paiId))) erros.push({ campo: 'categoriaPaiId', mensagem: 'categoriaPaiId deve ser um UUID válido.' });
  if ((permitirPai || temOrdem) && (!Number.isInteger(ordem) || ordem < 0)) erros.push({ campo: 'ordem', mensagem: 'ordem deve ser inteiro >= 0.' });
  return erros.length ? { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos informados.', erros) } : { nome, temNome, temOrdem, paiId, ordem };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminCategoriasPainel({ metodo, caminho, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const rota = semV1(caminho), ehPainel = metodo === 'GET' && rota === '/admin/painel', ehLista = metodo === 'GET' && rota === '/admin/categorias', ehCriar = metodo === 'POST' && rota === '/admin/categorias';
  const mId = (metodo === 'PATCH' || metodo === 'DELETE') ? rota.match(/^\/admin\/categorias\/([^/]+)$/) : null;
  if (!ehPainel && !ehLista && !ehCriar && !mId) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  if (ehPainel) return montarPainel(estado, agoraMs);
  if (ehLista) return { status: 200, corpo: { itens: [...estado.categorias].sort(ordenarCat).map((c) => serCat(estado, c)) } };
  if (ehCriar) {
    const ent = validarCamposCat(corpo, true); if (ent.falha) return ent.falha;
    const pai = ent.paiId ? estado.categorias.find((c) => c.id === ent.paiId) : null;
    if (ent.paiId && !pai) return estado.categorias.some((c) => c.subcategorias.some((s) => s.id === ent.paiId))
      ? erroAdmin(422, 'HIERARQUIA_CATEGORIA_INVALIDA', 'Hierarquia inválida', 'A árvore de Categorias permite no máximo dois níveis.')
      : erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria pai não encontrada', 'Categoria pai inexistente.');
    const irmas = pai ? pai.subcategorias : estado.categorias, slug = gerarSlug(ent.nome);
    if (dupIrma(irmas, ent.nome, slug)) return erroAdmin(409, 'CATEGORIA_DUPLICADA', 'Categoria duplicada', 'Já existe uma Categoria ou Subcategoria com este nome neste nível.');
    const id = proximoUuidAdmin(estado), novo = pai ? { id, nome: ent.nome, slug, ordem: ent.ordem } : { id, nome: ent.nome, slug, ordem: ent.ordem, subcategorias: [] };
    irmas.push(novo);
    const saida = pai ? { ...serSub(estado, pai.id, novo), subcategorias: [] } : serCat(estado, novo);
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'CATEGORIA', entidadeId: id, acao: 'CRIAR', antes: null, depois: saida }, agoraMs);
    return { status: 201, corpo: saida };
  }
  const catId = decodeURIComponent(mId[1]);
  if (!UUID_RE.test(catId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'categoriaId deve ser um UUID válido.');
  const loc = localizarCat(estado, catId);
  if (!loc) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Categoria não encontrada', 'Categoria ou Subcategoria inexistente.');
  if (metodo === 'PATCH') {
    const ent = validarCamposCat(corpo, false); if (ent.falha) return ent.falha;
    const slug = ent.temNome ? gerarSlug(ent.nome) : loc.item.slug;
    if (ent.temNome && dupIrma(loc.irmas, ent.nome, slug, loc.item.id)) return erroAdmin(409, 'CATEGORIA_DUPLICADA', 'Categoria duplicada', 'Já existe uma Categoria ou Subcategoria com este nome neste nível.');
    const antes = serLoc(estado, loc);
    if (ent.temNome) { loc.item.nome = ent.nome; loc.item.slug = slug; estado.produtos.forEach((p) => { if (loc.nivel === 1 && p.categoriaId === loc.item.id) p.categoriaNome = ent.nome; if (loc.nivel === 2 && p.subcategoriaId === loc.item.id) p.subcategoriaNome = ent.nome; }); }
    if (ent.temOrdem) loc.item.ordem = ent.ordem;
    const depois = serLoc(estado, loc);
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'CATEGORIA', entidadeId: loc.item.id, acao: 'ATUALIZAR', antes, depois }, agoraMs);
    return { status: 200, corpo: depois };
  }
  const totalSubcategorias = loc.nivel === 1 ? loc.item.subcategorias.length : 0, totalProdutos = loc.nivel === 1 ? contarCat(estado, loc.item) : contarSub(estado, loc.item.id);
  if (totalSubcategorias > 0 || totalProdutos > 0) return erroAdmin(409, 'CATEGORIA_NAO_VAZIA', 'Categoria não vazia', `Há ${totalSubcategorias} subcategoria(s) e ${totalProdutos} produto(s) vinculados.`, [], { totalSubcategorias, totalProdutos });
  const antes = serLoc(estado, loc); loc.irmas.splice(loc.idx, 1);
  registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'CATEGORIA', entidadeId: loc.item.id, acao: 'EXCLUIR', antes, depois: null }, agoraMs);
  return { status: 204, corpo: null };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const rota = semV1(caminho);
  if (rota !== '/admin/painel' && rota !== '/admin/categorias' && !rota.startsWith('/admin/categorias/')) return false;
  let corpo = null;
  if (metodo === 'POST' || metodo === 'PATCH') { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; } }
  const saida = manipularAdminCategoriasPainel({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) {
    if (Object.keys(saida.corpo).some((k) => !CHAVES_PROB.has(k))) enviarJson(res, saida.status, { type: `https://loja-eletronicos.local/erros/${saida.corpo.codigo.toLowerCase().replace(/_/g, '-')}`, instance, correlationId, ...saida.corpo }, correlationId, { 'Content-Type': 'application/problem+json' });
    else enviarProblema(res, { ...saida.corpo, instance, correlationId });
  } else if (saida.status === 204) { res.writeHead(204, { 'X-Correlation-Id': correlationId }); res.end(); }
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
