// Stub stateful Admin Cupons: CRUD, trava pos-uso RN-PRC-15 e historico de usos/devolucoes (UC-ADM-05, RN-PRC-04..15, D-26).
import { autenticarAdmin, erroAdmin, paginarAdmin, proximoUuidAdmin, registrarAuditoria } from './stub-m4-categorias-painel.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODIGO_RE = /^[A-Za-z0-9_-]{2,50}$/, ISO_DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const RE_ID = /^\/admin\/cupons\/([^/]+)$/, RE_USOS = /^\/admin\/cupons\/([^/]+)\/usos$/, TIPOS = new Set(['VALOR_FIXO', 'PERCENTUAL']);
const CHAVES_CRIAR = new Set(['codigo', 'tipo', 'valorCentavos', 'percentual', 'tetoDescontoCentavos', 'validoDe', 'validoAte', 'limiteUsos', 'valorMinimoPedidoCentavos', 'umUsoPorCliente', 'acumulaComPromocao']);
const CHAVES_ATUALIZAR = new Set([...CHAVES_CRIAR, 'ativo']), CAMPOS_POS_USO = new Set(['validoDe', 'validoAte', 'limiteUsos', 'ativo']);
const ehObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const intPos = (v, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= max;
const parseIso = (v) => (typeof v === 'string' && ISO_DT_RE.test(v) ? Date.parse(v) : NaN);
const normalizarRotaEQuery = (caminho, query) => {
  const i = caminho.indexOf('?'), b = i === -1 ? caminho : caminho.slice(0, i), rota = b === '/v1' ? '/' : b.startsWith('/v1/') ? b.slice(3) : b;
  return { rota, params: query instanceof URLSearchParams ? query : ehObj(query) ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) : new URLSearchParams(i === -1 ? '' : caminho.slice(i + 1)) };
};
const sincronizarLegado = (c) => Object.assign(c, { inicioEm: c.validoDe, fimEm: c.validoAte, valorMinimoCentavos: c.valorMinimoPedidoCentavos, acumulavelComPromocao: c.acumulaComPromocao });

function garantirEstadoCupons(estado, agoraMs) {
  const alvo = /** @type {typeof estado & { historicoUsosCupom?: Array<{ id: string, cupomId: string, cupomCodigo: string, pedidoId: string, numeroPedido: number, clienteId: string, clienteNome: string, descontoCentavos: number, criadoEm: string, devolvidoEm: string | null }>, pedidos?: Map<string, { usuarioId: string, clienteNome?: string, pedido: Record<string, unknown> }> }} */ (estado);
  alvo.cupons.forEach((c, idx) => {
    const it = /** @type {Record<string, unknown>} */ (c);
    it.id ??= `80000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`;
    it.validoDe ??= it.inicioEm ?? new Date(agoraMs).toISOString();
    it.validoAte ??= it.fimEm ?? new Date(agoraMs + 86_400_000).toISOString();
    if (it.valorMinimoPedidoCentavos === undefined) it.valorMinimoPedidoCentavos = it.valorMinimoCentavos ?? null;
    if (it.acumulaComPromocao === undefined) it.acumulaComPromocao = it.acumulavelComPromocao ?? true;
    if (it.limiteUsos === undefined) it.limiteUsos = it.codigo === 'LIMITADO1' ? 1 : null;
    if (it.umUsoPorCliente === undefined) it.umUsoPorCliente = it.codigo === 'UNICO15';
    it.criadoEm ??= it.validoDe;
    sincronizarLegado(it);
  });
  alvo.historicoUsosCupom ??= [];
  for (const reg of alvo.pedidos instanceof Map ? alvo.pedidos.values() : []) {
    const p = reg?.pedido;
    if (!p?.cupomCodigo) continue;
    const codUp = String(p.cupomCodigo).trim().toUpperCase(), cupom = /** @type {Record<string, unknown> | undefined} */ (alvo.cupons.find((c) => c.codigo.toUpperCase() === codUp));
    const devolvidoEm = p.status === 'CANCELADO' ? String(p.canceladoEm ?? new Date(agoraMs).toISOString()) : null, ex = alvo.historicoUsosCupom.find((u) => u.pedidoId === p.id);
    if (ex) { if (!ex.devolvidoEm && devolvidoEm) ex.devolvidoEm = devolvidoEm; if (!ex.cupomId && cupom) ex.cupomId = String(cupom.id); }
    else if (cupom) alvo.historicoUsosCupom.push({ id: proximoUuidAdmin(estado), cupomId: String(cupom.id), cupomCodigo: String(cupom.codigo), pedidoId: String(p.id), numeroPedido: Number(p.numero), clienteId: reg.usuarioId, clienteNome: reg.clienteNome ?? 'Cliente', descontoCentavos: Math.max(1, Number(p.descontoCupomCentavos) || 1), criadoEm: String(p.criadoEm ?? new Date(agoraMs).toISOString()), devolvidoEm });
  }
  return alvo;
}

const usosDoCupom = (alvo, cupom) => alvo.historicoUsosCupom
  .filter((u) => u.cupomId === cupom.id || (!u.cupomId && typeof u.cupomCodigo === 'string' && u.cupomCodigo.toUpperCase() === cupom.codigo.toUpperCase()))
  .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.numeroPedido - a.numeroPedido || b.id.localeCompare(a.id));
const statsUsos = (usos) => { const totalDevolvidos = usos.filter((u) => u.devolvidoEm !== null).length; return { totalUsosAtivos: usos.length - totalDevolvidos, totalDevolvidos, jaUtilizado: usos.length > 0 }; };
const serCupom = (c, st) => ({ id: c.id, codigo: c.codigo, tipo: c.tipo, valorCentavos: c.valorCentavos, percentual: c.percentual, tetoDescontoCentavos: c.tetoDescontoCentavos, validoDe: c.validoDe, validoAte: c.validoAte, limiteUsos: c.limiteUsos, usos: st.totalUsosAtivos, valorMinimoPedidoCentavos: c.valorMinimoPedidoCentavos, umUsoPorCliente: c.umUsoPorCliente, acumulaComPromocao: c.acumulaComPromocao, ativo: Boolean(c.ativo), jaUtilizado: st.jaUtilizado, criadoEm: c.criadoEm });
const serUso = (u) => ({ id: u.id, pedidoId: u.pedidoId, numeroPedido: u.numeroPedido, clienteId: u.clienteId, clienteNome: u.clienteNome, descontoCentavos: u.descontoCentavos, criadoEm: u.criadoEm, devolvidoEm: u.devolvidoEm });

function validarCandidatoCupom(cand, minUsosAtivos = 0) {
  const erros = [], add = (campo, mensagem) => erros.push({ campo, mensagem });
  if (typeof cand.codigo !== 'string' || !CODIGO_RE.test(cand.codigo)) add('codigo', 'Código deve ter 2 a 50 caracteres alfanuméricos, _ ou -.');
  if (!TIPOS.has(cand.tipo)) add('tipo', 'tipo deve ser VALOR_FIXO ou PERCENTUAL.');
  else if (cand.tipo === 'VALOR_FIXO') {
    if (!intPos(cand.valorCentavos)) add('valorCentavos', 'valorCentavos deve ser inteiro >= 1 para VALOR_FIXO.');
    if (cand.percentual !== null && cand.percentual !== undefined) add('percentual', 'percentual deve ser nulo para VALOR_FIXO.');
    if (cand.tetoDescontoCentavos !== null && cand.tetoDescontoCentavos !== undefined) add('tetoDescontoCentavos', 'tetoDescontoCentavos é permitido somente para PERCENTUAL.');
  } else {
    if (!intPos(cand.percentual, 100)) add('percentual', 'percentual deve ser inteiro entre 1 e 100.');
    if (cand.valorCentavos !== null && cand.valorCentavos !== undefined) add('valorCentavos', 'valorCentavos deve ser nulo para PERCENTUAL.');
    if (cand.tetoDescontoCentavos !== null && cand.tetoDescontoCentavos !== undefined && !intPos(cand.tetoDescontoCentavos)) add('tetoDescontoCentavos', 'tetoDescontoCentavos deve ser nulo ou inteiro >= 1.');
  }
  const inicioMs = parseIso(cand.validoDe), fimMs = parseIso(cand.validoAte);
  if (!Number.isFinite(inicioMs)) add('validoDe', 'validoDe deve ser data/hora ISO 8601 válida.');
  if (!Number.isFinite(fimMs) || (Number.isFinite(inicioMs) && fimMs <= inicioMs)) add('validoAte', 'validoAte deve ser data/hora ISO 8601 posterior a validoDe.');
  if (cand.limiteUsos != null && (!intPos(cand.limiteUsos) || cand.limiteUsos < minUsosAtivos)) add('limiteUsos', `limiteUsos deve ser nulo ou inteiro >= ${Math.max(1, minUsosAtivos)}.`);
  if (cand.valorMinimoPedidoCentavos != null && !intPos(cand.valorMinimoPedidoCentavos)) add('valorMinimoPedidoCentavos', 'valorMinimoPedidoCentavos deve ser nulo ou inteiro >= 1.');
  for (const k of ['umUsoPorCliente', 'acumulaComPromocao', 'ativo']) if (typeof cand[k] !== 'boolean') add(k, `${k} deve ser booleano.`);
  if (erros.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos do Cupom.', erros) };
  return { dados: { codigo: cand.codigo.toUpperCase(), tipo: cand.tipo, valorCentavos: cand.tipo === 'VALOR_FIXO' ? cand.valorCentavos : null, percentual: cand.tipo === 'PERCENTUAL' ? cand.percentual : null, tetoDescontoCentavos: cand.tipo === 'PERCENTUAL' ? (cand.tetoDescontoCentavos ?? null) : null, validoDe: new Date(inicioMs).toISOString(), validoAte: new Date(fimMs).toISOString(), limiteUsos: cand.limiteUsos ?? null, valorMinimoPedidoCentavos: cand.valorMinimoPedidoCentavos ?? null, umUsoPorCliente: cand.umUsoPorCliente, acumulaComPromocao: cand.acumulaComPromocao, ativo: cand.ativo } };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminCupons({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const ehListar = metodo === 'GET' && rota === '/admin/cupons', ehCriar = metodo === 'POST' && rota === '/admin/cupons';
  const mId = (metodo === 'GET' || metodo === 'PATCH') ? rota.match(RE_ID) : null, mUsos = metodo === 'GET' ? rota.match(RE_USOS) : null;
  if (!ehListar && !ehCriar && !mId && !mUsos) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  const alvo = garantirEstadoCupons(estado, agoraMs);
  if (ehListar) {
    const busca = params.get('busca'), ativoRaw = params.get('ativo'), erros = [];
    if (busca !== null && busca.length > 50) erros.push({ campo: 'busca', mensagem: 'busca deve ter no máximo 50 caracteres.' });
    if (ativoRaw !== null && ativoRaw !== 'true' && ativoRaw !== 'false') erros.push({ campo: 'ativo', mensagem: 'ativo deve ser true ou false.' });
    if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Filtros inválidos', 'Verifique os filtros de cupons.', erros);
    const termo = busca ? busca.trim().toUpperCase() : '';
    const lista = alvo.cupons.map((c) => serCupom(c, statsUsos(usosDoCupom(alvo, c))))
      .filter((c) => (!termo || c.codigo.toUpperCase().includes(termo)) && (ativoRaw === null || c.ativo === (ativoRaw === 'true')))
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || a.codigo.localeCompare(b.codigo));
    const pag = paginarAdmin(lista, params);
    return pag.falha ? pag.falha : { status: 200, corpo: pag };
  }
  if (ehCriar) {
    if (!ehObj(corpo)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Corpo JSON deve ser um objeto.');
    const extras = Object.keys(corpo).filter((k) => !CHAVES_CRIAR.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
    if (extras.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos no Cupom.', extras);
    const val = validarCandidatoCupom({ valorCentavos: null, percentual: null, tetoDescontoCentavos: null, limiteUsos: null, valorMinimoPedidoCentavos: null, ...corpo, ativo: true });
    if (val.falha) return val.falha;
    if (alvo.cupons.some((c) => c.codigo.toUpperCase() === val.dados.codigo)) return erroAdmin(409, 'CUPOM_DUPLICADO', 'Cupom duplicado', 'Já existe um Cupom com este código.');
    const novo = sincronizarLegado({ id: proximoUuidAdmin(estado), ...val.dados, criadoEm: new Date(agoraMs).toISOString() });
    alvo.cupons.push(novo);
    const saida = serCupom(novo, { totalUsosAtivos: 0, totalDevolvidos: 0, jaUtilizado: false });
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'CUPOM', entidadeId: novo.id, acao: 'CRIAR', antes: null, depois: saida }, agoraMs);
    return { status: 201, corpo: saida };
  }
  const cupomId = decodeURIComponent((mId ?? mUsos)[1]);
  if (!UUID_RE.test(cupomId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'cupomId deve ser um UUID válido.');
  const cupom = /** @type {Record<string, unknown> | undefined} */ (alvo.cupons.find((c) => /** @type {Record<string, unknown>} */ (c).id === cupomId));
  if (!cupom) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Cupom não encontrado', 'Cupom inexistente.');
  const usos = usosDoCupom(alvo, cupom), st = statsUsos(usos);
  if (mUsos) { const pag = paginarAdmin(usos, params); return pag.falha ? pag.falha : { status: 200, corpo: { totalUsosAtivos: st.totalUsosAtivos, totalDevolvidos: st.totalDevolvidos, itens: pag.itens.map(serUso), page: pag.page, size: pag.size, total: pag.total } }; }
  if (metodo === 'GET') return { status: 200, corpo: serCupom(cupom, st) };
  if (!ehObj(corpo) || Object.keys(corpo).length === 0) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe ao menos um campo para atualizar o Cupom.');
  const extras = Object.keys(corpo).filter((k) => !CHAVES_ATUALIZAR.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
  if (extras.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos na atualização do Cupom.', extras);
  if (st.jaUtilizado) {
    const travados = Object.keys(corpo).filter((k) => !CAMPOS_POS_USO.has(k));
    if (travados.length) return erroAdmin(409, 'CUPOM_JA_UTILIZADO', 'Cupom já utilizado', 'Após o primeiro uso, apenas validade, limite de usos e situação podem ser alterados (RN-PRC-15).', travados.map((campo) => ({ campo, mensagem: 'Campo travado após o primeiro uso do Cupom.' })));
  }
  const cand = { ...cupom, ...corpo };
  if (corpo.tipo !== undefined && corpo.tipo !== cupom.tipo) {
    if (corpo.tipo === 'PERCENTUAL' && corpo.valorCentavos === undefined) cand.valorCentavos = null;
    if (corpo.tipo === 'VALOR_FIXO') { if (corpo.percentual === undefined) cand.percentual = null; if (corpo.tetoDescontoCentavos === undefined) cand.tetoDescontoCentavos = null; }
  }
  const val = validarCandidatoCupom(cand, st.totalUsosAtivos);
  if (val.falha) return val.falha;
  if (alvo.cupons.some((c) => /** @type {Record<string, unknown>} */ (c).id !== cupom.id && c.codigo.toUpperCase() === val.dados.codigo)) return erroAdmin(409, 'CUPOM_DUPLICADO', 'Cupom duplicado', 'Já existe outro Cupom com este código.');
  const antes = serCupom(cupom, st);
  sincronizarLegado(Object.assign(cupom, val.dados));
  const depois = serCupom(cupom, st);
  registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'CUPOM', entidadeId: String(cupom.id), acao: 'ATUALIZAR', antes, depois }, agoraMs);
  return { status: 200, corpo: depois };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const { rota } = normalizarRotaEQuery(caminho), lerBody = (metodo === 'POST' && rota === '/admin/cupons') || (metodo === 'PATCH' && RE_ID.test(rota));
  if (!lerBody && !(metodo === 'GET' && (rota === '/admin/cupons' || RE_ID.test(rota) || RE_USOS.test(rota)))) return false;
  let corpo = null;
  if (lerBody) { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; } }
  const saida = manipularAdminCupons({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
