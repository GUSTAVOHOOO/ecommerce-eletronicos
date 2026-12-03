// Stub stateful Admin: Promocoes e Configuracoes da loja (UC-ADM-04, UC-ADM-06, RN-PRC-01..03, RN-PED-03..04, D-10, D-11).
import { CONFIGURACAO_LOJA_INICIAL } from './fixtures-marco1.mjs';
import { autenticarAdmin, erroAdmin, paginarAdmin, proximoUuidAdmin, registrarAuditoria } from './stub-m4-categorias-painel.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const RE_PROD_PROMO = /^\/admin\/produtos\/([^/]+)\/promocoes$/, RE_PROMO_ENC = /^\/admin\/promocoes\/([^/]+)\/encerramento$/, RE_PROMO_ID = /^\/admin\/promocoes\/([^/]+)$/;
const CHAVES_PROMO = new Set(['precoPromocionalCentavos', 'inicioEm', 'fimEm']), CHAVES_PROB = new Set(['status', 'codigo', 'title', 'detail', 'erros']);
const CHAVES_CONFIG = new Set(['freteGratisAcimaDeCentavos', 'maxUnidadesPorProduto', 'maxPedidosAguardando', 'parcelaMinimaCentavos']);
const LIMITES_CONFIG = [
  ['freteGratisAcimaDeCentavos', 1, Number.MAX_SAFE_INTEGER, 'freteGratisAcimaDeCentavos deve ser inteiro >= 1.'],
  ['maxUnidadesPorProduto', 1, 100, 'maxUnidadesPorProduto deve ser inteiro entre 1 e 100.'],
  ['maxPedidosAguardando', 1, 50, 'maxPedidosAguardando deve ser inteiro entre 1 e 50.'],
  ['parcelaMinimaCentavos', 1, Number.MAX_SAFE_INTEGER, 'parcelaMinimaCentavos deve ser inteiro >= 1.'],
];

const semV1 = (c) => { const i = c.indexOf('?'), p = i === -1 ? c : c.slice(0, i); return p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p; };
const validarObj = (c, set) => (!c || typeof c !== 'object' || Array.isArray(c) ? [{ campo: '<raiz>', mensagem: 'Corpo JSON deve ser um objeto.' }] : Object.keys(c).filter((k) => !set.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` })));
const parseIso = (v) => (typeof v === 'string' && ISO_DT_RE.test(v) ? Date.parse(v) : NaN);
const ehVigente = (p, agoraMs) => { const i = Date.parse(p.inicioEm), f = Date.parse(p.fimEm); return agoraMs >= i && agoraMs < f; };
const serPromocao = (p, agoraMs) => ({ id: p.id, produtoId: p.produtoId, precoPromocionalCentavos: p.precoPromocionalCentavos, inicioEm: p.inicioEm, fimEm: p.fimEm, vigente: ehVigente(p, agoraMs), criadaEm: p.criadaEm });

function garantirEstado(estado, agoraMs) {
  const alvo = /** @type {typeof estado & { promocoes?: Array<{ id: string, produtoId: string, precoPromocionalCentavos: number, inicioEm: string, fimEm: string, criadaEm: string }>, configuracoesLoja?: { freteGratisAcimaDeCentavos: number, maxUnidadesPorProduto: number, maxPedidosAguardando: number, parcelaMinimaCentavos: number, atualizadoEm: string } }} */ (estado);
  if (!Array.isArray(alvo.promocoes)) {
    alvo.promocoes = estado.produtos.filter((p) => p.promocao).map((p) => ({ id: p.promocao.id, produtoId: p.id, precoPromocionalCentavos: p.promocao.precoPromocionalCentavos, inicioEm: p.promocao.inicioEm, fimEm: p.promocao.fimEm, criadaEm: p.criadoEm ?? new Date(agoraMs).toISOString() }));
  }
  alvo.configuracoesLoja ??= { freteGratisAcimaDeCentavos: CONFIGURACAO_LOJA_INICIAL.freteGratisAcimaDeCentavos, maxUnidadesPorProduto: CONFIGURACAO_LOJA_INICIAL.maxUnidadesPorPedido, maxPedidosAguardando: CONFIGURACAO_LOJA_INICIAL.maxPedidosAguardando, parcelaMinimaCentavos: CONFIGURACAO_LOJA_INICIAL.parcelaMinimaCentavos, atualizadoEm: '2026-01-01T12:00:00.000Z' };
  return alvo;
}

function sincronizarProdutoPromocao(alvo, produtoId, agoraMs) {
  const prod = alvo.produtos.find((p) => p.id === produtoId);
  if (!prod) return;
  const doProd = alvo.promocoes.filter((pr) => pr.produtoId === produtoId);
  const ativa = doProd.find((pr) => ehVigente(pr, agoraMs)) ?? doProd.filter((pr) => Date.parse(pr.inicioEm) > agoraMs).sort((a, b) => Date.parse(a.inicioEm) - Date.parse(b.inicioEm))[0] ?? null;
  prod.promocao = ativa ? { id: ativa.id, precoPromocionalCentavos: ativa.precoPromocionalCentavos, inicioEm: ativa.inicioEm, fimEm: ativa.fimEm } : null;
}

function validarCriarPromocao(corpo) {
  const erros = validarObj(corpo, CHAVES_PROMO);
  if (erros.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos inválidos na promoção.', erros) };
  const preco = corpo.precoPromocionalCentavos, inicioMs = parseIso(corpo.inicioEm), fimMs = parseIso(corpo.fimEm);
  if (typeof preco !== 'number' || !Number.isSafeInteger(preco) || preco < 1) erros.push({ campo: 'precoPromocionalCentavos', mensagem: 'precoPromocionalCentavos deve ser inteiro >= 1.' });
  if (!Number.isFinite(inicioMs)) erros.push({ campo: 'inicioEm', mensagem: 'inicioEm deve ser data/hora ISO 8601 válida.' });
  if (!Number.isFinite(fimMs)) erros.push({ campo: 'fimEm', mensagem: 'fimEm deve ser data/hora ISO 8601 válida.' });
  return erros.length ? { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos da promoção.', erros) } : { preco, inicioMs, fimMs };
}

function validarConfiguracoes(corpo) {
  const erros = validarObj(corpo, CHAVES_CONFIG);
  if (erros.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos inválidos nas configurações.', erros) };
  for (const [campo, min, max, mensagem] of LIMITES_CONFIG) {
    const v = corpo[campo];
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) erros.push({ campo, mensagem });
  }
  return erros.length ? { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Todos os limites da loja devem ser positivos dentro da faixa permitida.', erros) } : { ok: true };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminPromocoesConfig({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const rota = semV1(caminho);
  const mProd = (metodo === 'GET' || metodo === 'POST') ? rota.match(RE_PROD_PROMO) : null;
  const mEnc = metodo === 'POST' ? rota.match(RE_PROMO_ENC) : null;
  const mDel = metodo === 'DELETE' ? rota.match(RE_PROMO_ID) : null;
  const ehConfig = (metodo === 'GET' || metodo === 'PUT') && rota === '/admin/configuracoes';
  if (!mProd && !mEnc && !mDel && !ehConfig) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  const alvo = garantirEstado(estado, agoraMs);

  if (ehConfig) {
    if (metodo === 'GET') return { status: 200, corpo: { ...alvo.configuracoesLoja } };
    const val = validarConfiguracoes(corpo); if (val.falha) return val.falha;
    const antes = { ...alvo.configuracoesLoja };
    alvo.configuracoesLoja = { freteGratisAcimaDeCentavos: /** @type {number} */ (corpo.freteGratisAcimaDeCentavos), maxUnidadesPorProduto: /** @type {number} */ (corpo.maxUnidadesPorProduto), maxPedidosAguardando: /** @type {number} */ (corpo.maxPedidosAguardando), parcelaMinimaCentavos: /** @type {number} */ (corpo.parcelaMinimaCentavos), atualizadoEm: new Date(agoraMs).toISOString() };
    const depois = { ...alvo.configuracoesLoja };
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'CONFIGURACAO_LOJA', entidadeId: 'loja', acao: 'ATUALIZAR', antes, depois }, agoraMs);
    return { status: 200, corpo: depois };
  }

  if (mProd) {
    const produtoId = decodeURIComponent(mProd[1]);
    if (!UUID_RE.test(produtoId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'produtoId deve ser um UUID válido.');
    const produto = alvo.produtos.find((p) => p.id === produtoId);
    if (!produto) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado', 'Produto inexistente.');
    if (metodo === 'GET') {
      const lista = alvo.promocoes.filter((pr) => pr.produtoId === produtoId).sort((a, b) => Date.parse(b.inicioEm) - Date.parse(a.inicioEm) || b.id.localeCompare(a.id));
      const pag = paginarAdmin(lista, query);
      return pag.falha ? pag.falha : { status: 200, corpo: { itens: pag.itens.map((pr) => serPromocao(pr, agoraMs)), page: pag.page, size: pag.size, total: pag.total } };
    }
    const ent = validarCriarPromocao(corpo); if (ent.falha) return ent.falha;
    if (ent.fimMs <= ent.inicioMs) return erroAdmin(422, 'PRECO_PROMOCIONAL_INVALIDO', 'Período inválido', 'A data de fim deve ser posterior à data de início.', [{ campo: 'fimEm', mensagem: 'fimEm deve ser posterior a inicioEm.' }]);
    const precoNormal = produto.precoOriginalCentavos ?? /** @type {{ precoCentavos?: number }} */ (produto).precoCentavos ?? 0;
    if (ent.preco >= precoNormal) return erroAdmin(422, 'PRECO_PROMOCIONAL_INVALIDO', 'Preço promocional inválido', 'O preço promocional deve ser menor que o preço atual do produto.', [{ campo: 'precoPromocionalCentavos', mensagem: 'Preço promocional deve ser menor que o preço normal do produto.' }]);
    const conflito = alvo.promocoes.find((pr) => pr.produtoId === produtoId && Date.parse(pr.inicioEm) < Date.parse(pr.fimEm) && ent.inicioMs < Date.parse(pr.fimEm) && Date.parse(pr.inicioEm) < ent.fimMs);
    if (conflito) return erroAdmin(409, 'PROMOCAO_SOBREPOSTA', 'Promoção sobreposta', 'O período informado se sobrepõe a outra promoção deste produto.', [], { promocaoConflitante: { id: conflito.id, inicioEm: conflito.inicioEm, fimEm: conflito.fimEm, precoPromocionalCentavos: conflito.precoPromocionalCentavos } });
    const nova = { id: proximoUuidAdmin(estado), produtoId, precoPromocionalCentavos: ent.preco, inicioEm: new Date(ent.inicioMs).toISOString(), fimEm: new Date(ent.fimMs).toISOString(), criadaEm: new Date(agoraMs).toISOString() };
    alvo.promocoes.push(nova);
    sincronizarProdutoPromocao(alvo, produtoId, agoraMs);
    const saida = serPromocao(nova, agoraMs);
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'PROMOCAO', entidadeId: nova.id, acao: 'CRIAR', antes: null, depois: saida }, agoraMs);
    return { status: 201, corpo: saida };
  }

  const promocaoId = decodeURIComponent((mEnc ?? mDel)[1]);
  if (!UUID_RE.test(promocaoId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'promocaoId deve ser um UUID válido.');
  const idx = alvo.promocoes.findIndex((pr) => pr.id === promocaoId);
  if (idx === -1) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Promoção não encontrada', 'Promoção inexistente.');
  const promo = alvo.promocoes[idx];
  if (mEnc) {
    if (!ehVigente(promo, agoraMs)) return erroAdmin(409, 'PROMOCAO_NAO_VIGENTE', 'Promoção não vigente', 'Apenas promoções vigentes podem ser encerradas antecipadamente.');
    const antes = serPromocao(promo, agoraMs);
    promo.fimEm = new Date(agoraMs).toISOString();
    sincronizarProdutoPromocao(alvo, promo.produtoId, agoraMs);
    const depois = serPromocao(promo, agoraMs);
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'PROMOCAO', entidadeId: promo.id, acao: 'ENCERRAR', antes, depois }, agoraMs);
    return { status: 200, corpo: depois };
  }
  if (Date.parse(promo.inicioEm) <= agoraMs) return erroAdmin(409, 'PROMOCAO_JA_INICIADA', 'Promoção já iniciada', 'Apenas promoções futuras que ainda não começaram podem ser excluídas.');
  const antes = serPromocao(promo, agoraMs);
  alvo.promocoes.splice(idx, 1);
  sincronizarProdutoPromocao(alvo, promo.produtoId, agoraMs);
  registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'PROMOCAO', entidadeId: promo.id, acao: 'EXCLUIR', antes, depois: null }, agoraMs);
  return { status: 204, corpo: null };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const rota = semV1(caminho), lerBody = (metodo === 'POST' && RE_PROD_PROMO.test(rota)) || (metodo === 'PUT' && rota === '/admin/configuracoes');
  if (!lerBody && !((metodo === 'GET' && RE_PROD_PROMO.test(rota)) || (metodo === 'POST' && RE_PROMO_ENC.test(rota)) || (metodo === 'DELETE' && RE_PROMO_ID.test(rota)) || (metodo === 'GET' && rota === '/admin/configuracoes'))) return false;
  let corpo = null;
  if (lerBody) { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; } }
  const saida = manipularAdminPromocoesConfig({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) {
    if (Object.keys(saida.corpo).some((k) => !CHAVES_PROB.has(k))) enviarJson(res, saida.status, { type: `https://loja-eletronicos.local/erros/${saida.corpo.codigo.toLowerCase().replace(/_/g, '-')}`, instance, correlationId, ...saida.corpo }, correlationId, { 'Content-Type': 'application/problem+json' });
    else enviarProblema(res, { ...saida.corpo, instance, correlationId });
  } else if (saida.status === 204) { res.writeHead(204, { 'X-Correlation-Id': correlationId }); res.end(); }
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
