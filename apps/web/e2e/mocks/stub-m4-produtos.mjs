// Stub stateful Admin Produtos: CRUD, ativação e desativação (UC-ADM-02, RN-CAT-01..09, D-31, D-32).
import { autenticarAdmin, erroAdmin, paginarAdmin, proximoUuidAdmin, registrarAuditoria } from './stub-m4-categorias-painel.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAVES_PROD = new Set(['nome', 'marca', 'descricao', 'precoCentavos', 'categoriaId', 'pesoGramas', 'estoqueMinimo', 'garantiaContratualMeses', 'especificacoes']), CHAVES_ESP = new Set(['nome', 'valor', 'ordem']);
const ESTOQUE_MIN_PADRAO = 5, norm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ehObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v)), intEntre = (v, min, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const normalizarRotaEQuery = (caminho, query) => {
  const i = caminho.indexOf('?'), b = i === -1 ? caminho : caminho.slice(0, i), rota = b === '/v1' ? '/' : b.startsWith('/v1/') ? b.slice(3) : b;
  return { rota, params: query instanceof URLSearchParams ? query : ehObj(query) ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) : new URLSearchParams(i === -1 ? '' : caminho.slice(i + 1)) };
};
const gerarSlugUnico = (estado, nome, ignorarId = null) => {
  const base = norm(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 200) || 'produto';
  let cand = base, n = 2;
  while (estado.produtos.some((p) => p.id !== ignorarId && p.slug === cand)) cand = `${base}-${n++}`;
  return cand;
};
function resolverSubcategoria(estado, catId, statusInvalida = 422) {
  for (const pai of estado.categorias) {
    if (pai.id === catId) return { falha: erroAdmin(statusInvalida, 'HIERARQUIA_CATEGORIA_INVALIDA', 'Subcategoria obrigatória', 'Todo Produto deve pertencer a uma Subcategoria de nível 2.') };
    const sub = pai.subcategorias.find((s) => s.id === catId);
    if (sub) return (pai.ativo === false || sub.ativo === false) ? { falha: erroAdmin(statusInvalida, 'HIERARQUIA_CATEGORIA_INVALIDA', 'Categoria inativa', 'A Categoria ou Subcategoria vinculada está inativa.') } : { pai, sub };
  }
  return { falha: erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Subcategoria não encontrada', 'Subcategoria inexistente.') };
}
function serializarProdutoAdmin(estado, p, agoraMs) {
  const promos = [...(p.promocao ? [p.promocao] : []), ...(Array.isArray(p.promocoes) ? p.promocoes : [])];
  const vig = promos.find((pr) => pr && agoraMs >= Date.parse(pr.inicioEm) && agoraMs <= Date.parse(pr.fimEm));
  const vis = (estado.avaliacoes ?? []).filter((a) => a.produtoId === p.id && !a.oculta), totalAvaliacoes = vis.length;
  const notaMedia = totalAvaliacoes === 0 ? null : Math.round((vis.reduce((acc, a) => acc + a.nota, 0) / totalAvaliacoes) * 10) / 10;
  const estoque = p.estoqueDisponivel ?? 0, estoqueMinimo = p.estoqueMinimo ?? ESTOQUE_MIN_PADRAO;
  return {
    id: p.id, nome: p.nome, slug: p.slug, marca: p.marca, descricao: p.descricao, categoriaId: p.categoriaId, categoriaNome: p.categoriaNome,
    subcategoriaId: p.subcategoriaId, subcategoriaNome: p.subcategoriaNome, precoCentavos: p.precoOriginalCentavos,
    promocaoVigente: vig ? { id: vig.id, precoPromocionalCentavos: vig.precoPromocionalCentavos, inicioEm: vig.inicioEm, fimEm: vig.fimEm } : null,
    pesoGramas: p.pesoGramas, estoque, estoqueMinimo, abaixoEstoqueMinimo: estoque <= estoqueMinimo,
    garantiaContratualMeses: p.garantiaContratualMeses ?? null, ativo: Boolean(p.ativo), notaMedia, totalAvaliacoes,
    imagens: [...(p.imagens ?? [])].sort((a, b) => a.ordem - b.ordem).map((img) => ({ ...img })),
    especificacoes: [...(p.especificacoes ?? [])].sort((a, b) => a.ordem - b.ordem).map((e) => ({ nome: e.nome, valor: e.valor, ordem: e.ordem })),
    criadoEm: p.criadoEm, atualizadoEm: p.atualizadoEm ?? p.criadoEm,
  };
}
function validarEspecificacoes(raw, erros) {
  if (!Array.isArray(raw) || raw.length > 50) { erros.push({ campo: 'especificacoes', mensagem: 'Informe até 50 especificações válidas.' }); return []; }
  const out = [], vistos = new Set();
  for (let i = 0; i < raw.length; i += 1) {
    const it = raw[i], pref = `especificacoes[${i}]`;
    if (!ehObj(it)) { erros.push({ campo: pref, mensagem: 'Especificação deve ser um objeto.' }); continue; }
    for (const k of Object.keys(it)) if (!CHAVES_ESP.has(k)) erros.push({ campo: `${pref}.${k}`, mensagem: `Campo não permitido: ${k}.` });
    const nome = typeof it.nome === 'string' ? it.nome.trim() : '', valor = typeof it.valor === 'string' ? it.valor.trim() : '', ordem = it.ordem === undefined ? 0 : it.ordem;
    if (!nome || nome.length > 80) erros.push({ campo: `${pref}.nome`, mensagem: 'Nome deve ter entre 1 e 80 caracteres.' });
    else if (vistos.has(nome.toLowerCase())) erros.push({ campo: `${pref}.nome`, mensagem: 'Especificação duplicada.' });
    else vistos.add(nome.toLowerCase());
    if (!valor || valor.length > 255) erros.push({ campo: `${pref}.valor`, mensagem: 'Valor deve ter entre 1 e 255 caracteres.' });
    if (!intEntre(ordem, 0)) erros.push({ campo: `${pref}.ordem`, mensagem: 'Ordem deve ser inteiro >= 0.' });
    out.push({ nome, valor, ordem });
  }
  return out;
}
function validarCorpoProduto(corpo, criar) {
  if (!ehObj(corpo)) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Corpo JSON deve ser um objeto.') };
  const erros = Object.keys(corpo).filter((k) => !CHAVES_PROD.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
  if (erros.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos no produto.', erros) };
  if (!criar && Object.keys(corpo).length === 0) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe ao menos um campo para atualizar.') };
  const dados = {}, tem = (k) => corpo[k] !== undefined;
  for (const [k, min, max] of [['nome', 2, 200], ['marca', 1, 80], ['descricao', 1, 10000]]) {
    if (!criar && !tem(k)) continue;
    const v = typeof corpo[k] === 'string' ? corpo[k].trim() : '';
    if (v.length < min || v.length > max) erros.push({ campo: k, mensagem: `${k} deve ter entre ${min} e ${max} caracteres.` }); else dados[k] = v;
  }
  for (const [k, min, obg] of [['precoCentavos', 1, criar], ['pesoGramas', 1, criar], ['estoqueMinimo', 0, false]]) {
    if (!obg && !tem(k)) continue;
    if (!intEntre(corpo[k], min)) erros.push({ campo: k, mensagem: `${k} deve ser inteiro >= ${min}.` }); else dados[k] = corpo[k];
  }
  if (criar && !tem('estoqueMinimo')) dados.estoqueMinimo = ESTOQUE_MIN_PADRAO;
  if (criar || tem('categoriaId')) { if (typeof corpo.categoriaId !== 'string' || !UUID_RE.test(corpo.categoriaId)) erros.push({ campo: 'categoriaId', mensagem: 'categoriaId deve ser UUID.' }); else dados.categoriaId = corpo.categoriaId; }
  if (tem('garantiaContratualMeses')) { if (corpo.garantiaContratualMeses !== null && !intEntre(corpo.garantiaContratualMeses, 1, 120)) erros.push({ campo: 'garantiaContratualMeses', mensagem: 'Garantia deve ser null ou inteiro de 1 a 120.' }); else dados.garantiaContratualMeses = corpo.garantiaContratualMeses; }
  else if (criar) dados.garantiaContratualMeses = null;
  if (tem('especificacoes')) dados.especificacoes = validarEspecificacoes(corpo.especificacoes, erros); else if (criar) dados.especificacoes = [];
  return erros.length ? { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos informados.', erros) } : { dados };
}
function listarProdutos(params, estado, agoraMs) {
  const erros = [], busca = params.get('busca') ?? params.get('q'), catId = params.get('categoriaId'), ativoRaw = params.get('ativo'), baixoRaw = params.get('abaixoEstoqueMinimo');
  if (busca !== null && busca.length > 200) erros.push({ campo: 'busca', mensagem: 'Busca deve ter no máximo 200 caracteres.' });
  if (catId !== null && catId !== '' && !UUID_RE.test(catId)) erros.push({ campo: 'categoriaId', mensagem: 'categoriaId deve ser UUID.' });
  if (ativoRaw !== null && ativoRaw !== 'true' && ativoRaw !== 'false') erros.push({ campo: 'ativo', mensagem: 'ativo deve ser true ou false.' });
  if (baixoRaw !== null && baixoRaw !== 'true' && baixoRaw !== 'false') erros.push({ campo: 'abaixoEstoqueMinimo', mensagem: 'abaixoEstoqueMinimo deve ser true ou false.' });
  if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Filtros inválidos', 'Verifique os parâmetros de consulta.', erros);
  const termo = busca ? norm(busca).trim() : '';
  const filtrados = estado.produtos.map((p) => serializarProdutoAdmin(estado, p, agoraMs)).filter((p) => (
    (!termo || norm(`${p.nome} ${p.marca}`).includes(termo)) && (!catId || p.subcategoriaId === catId || p.categoriaId === catId)
    && (ativoRaw === null || p.ativo === (ativoRaw === 'true')) && (baixoRaw !== 'true' || p.abaixoEstoqueMinimo)
  )).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || a.id.localeCompare(b.id));
  const pag = paginarAdmin(filtrados, params);
  return pag.falha ? pag.falha : { status: 200, corpo: pag };
}
const concluirMutacao = (estado, autorId, prod, acao, antes, agoraMs, status = 200) => {
  prod.atualizadoEm = new Date(agoraMs).toISOString();
  const depois = serializarProdutoAdmin(estado, prod, agoraMs);
  registrarAuditoria(estado, { autorId, entidade: 'PRODUTO', entidadeId: prod.id, acao, antes, depois }, agoraMs);
  return { status, corpo: depois };
};

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminProdutos({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const ehListar = metodo === 'GET' && rota === '/admin/produtos', ehCriar = metodo === 'POST' && rota === '/admin/produtos';
  const mId = (metodo === 'GET' || metodo === 'PATCH') ? rota.match(/^\/admin\/produtos\/([^/]+)$/) : null;
  const mAcao = metodo === 'POST' ? rota.match(/^\/admin\/produtos\/([^/]+)\/(ativacao|desativacao)$/) : null;
  if (!ehListar && !ehCriar && !mId && !mAcao) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  if (ehListar) return listarProdutos(params, estado, agoraMs);
  if (ehCriar) {
    const val = validarCorpoProduto(corpo, true); if (val.falha) return val.falha;
    const sub = resolverSubcategoria(estado, val.dados.categoriaId, 422); if (sub.falha) return sub.falha;
    const id = proximoUuidAdmin(estado), agoraIso = new Date(agoraMs).toISOString(), d = val.dados;
    const novo = {
      id, nome: d.nome, slug: gerarSlugUnico(estado, d.nome), marca: d.marca, descricao: d.descricao,
      categoriaId: sub.pai.id, categoriaNome: sub.pai.nome, subcategoriaId: sub.sub.id, subcategoriaNome: sub.sub.nome,
      precoOriginalCentavos: d.precoCentavos, promocao: null, pesoGramas: d.pesoGramas, estoqueDisponivel: 0,
      estoqueMinimo: d.estoqueMinimo, garantiaLegalDias: 90, garantiaContratualMeses: d.garantiaContratualMeses,
      ativo: false, criadoEm: agoraIso, atualizadoEm: agoraIso, imagens: [], especificacoes: d.especificacoes,
    };
    estado.produtos.push(novo);
    return concluirMutacao(estado, auth.usuario.id, novo, 'CRIAR', null, agoraMs, 201);
  }
  const prodId = decodeURIComponent((mId ?? mAcao)[1]), prod = UUID_RE.test(prodId) ? estado.produtos.find((p) => p.id === prodId) : null;
  if (!UUID_RE.test(prodId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'produtoId deve ser UUID.');
  if (!prod) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado', 'Produto inexistente.');
  if (mId && metodo === 'GET') return { status: 200, corpo: serializarProdutoAdmin(estado, prod, agoraMs) };
  const antes = serializarProdutoAdmin(estado, prod, agoraMs);
  if (mId && metodo === 'PATCH') {
    const val = validarCorpoProduto(corpo, false); if (val.falha) return val.falha;
    const d = val.dados, sub = d.categoriaId ? resolverSubcategoria(estado, d.categoriaId, 422) : null;
    if (sub?.falha) return sub.falha;
    if (d.nome !== undefined) { prod.nome = d.nome; prod.slug = gerarSlugUnico(estado, d.nome, prod.id); }
    if (sub) Object.assign(prod, { categoriaId: sub.pai.id, categoriaNome: sub.pai.nome, subcategoriaId: sub.sub.id, subcategoriaNome: sub.sub.nome });
    if (d.precoCentavos !== undefined) prod.precoOriginalCentavos = d.precoCentavos;
    for (const k of ['marca', 'descricao', 'pesoGramas', 'estoqueMinimo', 'garantiaContratualMeses', 'especificacoes']) if (d[k] !== undefined) prod[k] = d[k];
    return concluirMutacao(estado, auth.usuario.id, prod, 'ATUALIZAR', antes, agoraMs);
  }
  if (mAcao[2] === 'ativacao') {
    if (!Array.isArray(prod.imagens) || prod.imagens.length < 1) return erroAdmin(409, 'PRODUTO_SEM_IMAGEM', 'Produto sem imagem', 'Envie pelo menos 1 imagem antes de ativar o Produto.');
    const sub = resolverSubcategoria(estado, prod.subcategoriaId, 409);
    if (sub.falha) return sub.falha.status === 404 ? erroAdmin(409, 'HIERARQUIA_CATEGORIA_INVALIDA', 'Categoria indisponível', 'A Subcategoria vinculada não está disponível.') : sub.falha;
    prod.ativo = true; return concluirMutacao(estado, auth.usuario.id, prod, 'ATIVAR', antes, agoraMs);
  }
  prod.ativo = false; return concluirMutacao(estado, auth.usuario.id, prod, 'DESATIVAR', antes, agoraMs);
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const { rota } = normalizarRotaEQuery(caminho), lerBody = (metodo === 'POST' && rota === '/admin/produtos') || (metodo === 'PATCH' && /^\/admin\/produtos\/[^/]+$/.test(rota));
  if (!lerBody && !(metodo === 'GET' && (rota === '/admin/produtos' || /^\/admin\/produtos\/[^/]+$/.test(rota))) && !(metodo === 'POST' && /^\/admin\/produtos\/[^/]+\/(ativacao|desativacao)$/.test(rota))) return false;
  let corpo = null;
  if (lerBody) { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; } }
  const saida = manipularAdminProdutos({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId }); else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
