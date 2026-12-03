// Stub stateful Admin: Regioes de Frete (10 digitos) e Moderacao de Avaliacoes (UC-ADM-06, UC-ADM-10, RN-FRT-01..07, RN-AVA-04..05).
import { REGIOES_FRETE_INICIAIS } from './fixtures-marco1.mjs';
import { recalcularResumoProduto } from './stub-m3-avaliacoes.mjs';
import { autenticarAdmin, erroAdmin, paginarAdmin, proximoUuidAdmin, registrarAuditoria } from './stub-m4-categorias-painel.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, DIGITO_RE = /^[0-9]$/, NOTA_RE = /^[1-5]$/;
const ISO_DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/, DIGITOS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const RE_REGIAO = /^\/admin\/frete\/regioes\/([^/]+)$/, RE_OCULTAR = /^\/admin\/avaliacoes\/([^/]+)\/ocultacao$/, RE_EXIBIR = /^\/admin\/avaliacoes\/([^/]+)\/exibicao$/;
const CHAVES_REGIAO = new Set(['prazoEntregaDiasUteis', 'faixas']), CHAVES_FAIXA = new Set(['pesoMinGramas', 'pesoMaxGramas', 'valorCentavos']), CHAVES_OCULTAR = new Set(['motivo']);
const ehObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const intEntre = (v, min, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const parseIso = (v) => (typeof v === 'string' && ISO_DT_RE.test(v) ? Date.parse(v) : NaN);
const normalizarRotaEQuery = (caminho, query) => {
  const i = caminho.indexOf('?'), b = i === -1 ? caminho : caminho.slice(0, i), rota = b === '/v1' ? '/' : b.startsWith('/v1/') ? b.slice(3) : b;
  return { rota, params: query instanceof URLSearchParams ? query : ehObj(query) ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) : new URLSearchParams(i === -1 ? '' : caminho.slice(i + 1)) };
};

function garantirRegioesFrete(estado) {
  const alvo = /** @type {typeof estado & { regioesFrete?: Record<string, { id: string, digitoCep: string, prazoEntregaDiasUteis: number, faixas: Array<{ id: string, pesoMinGramas: number, pesoMaxGramas: number | null, valorCentavos: number }> }> }} */ (estado);
  if (!alvo.regioesFrete) {
    alvo.regioesFrete = Object.fromEntries(DIGITOS.map((d) => {
      const base = REGIOES_FRETE_INICIAIS[/** @type {keyof typeof REGIOES_FRETE_INICIAIS} */ (d)];
      return [d, { id: `71000000-0000-4000-8000-00000000000${d}`, digitoCep: d, prazoEntregaDiasUteis: base.prazoEntregaDiasUteis, faixas: base.faixas.map((f, idx) => ({ id: `72000000-0000-4000-8000-${String(Number(d) * 100 + idx + 1).padStart(12, '0')}`, ...f })) }];
    }));
  }
  return alvo;
}

const serRegiao = (r) => ({ id: r.id, digitoCep: r.digitoCep, prazoEntregaDiasUteis: r.prazoEntregaDiasUteis, faixas: r.faixas.map((f) => ({ id: f.id, pesoMinGramas: f.pesoMinGramas, pesoMaxGramas: f.pesoMaxGramas, valorCentavos: f.valorCentavos })) });
const resolverClienteId = (e, av) => av.clienteId ?? av.usuarioId ?? e.usuarios.find((u) => u.papel === 'CLIENTE' && u.nome === av.autorNome)?.id ?? e.usuarios.find((u) => u.papel === 'CLIENTE')?.id ?? '10000000-0000-4000-8000-000000000003';
const serAvaliacaoAdmin = (e, av) => {
  const oc = Boolean(av.oculta);
  return { id: av.id, produtoId: av.produtoId, produtoNome: e.produtos.find((p) => p.id === av.produtoId)?.nome ?? 'Produto indisponível', clienteId: resolverClienteId(e, av), autorNome: av.autorNome, nota: av.nota, comentario: av.comentario ?? null, oculta: oc, motivoOcultacao: oc ? (av.motivoOcultacao ?? 'Ocultada pela moderação.') : null, ocultadaPorNome: oc ? (av.ocultadaPorNome ?? 'Administrador Inicial') : null, ocultadaEm: oc ? (av.ocultadaEm ?? av.atualizadoEm ?? av.criadoEm) : null, criadoEm: av.criadoEm, atualizadoEm: av.atualizadoEm };
};

function validarAtualizarRegiao(corpo) {
  if (!ehObj(corpo)) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Corpo JSON deve ser um objeto.') };
  const extras = Object.keys(corpo).filter((k) => !CHAVES_REGIAO.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
  if (extras.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos na Região de Frete.', extras) };
  const erros = [];
  if (!intEntre(corpo.prazoEntregaDiasUteis, 1, 90)) erros.push({ campo: 'prazoEntregaDiasUteis', mensagem: 'prazoEntregaDiasUteis deve ser inteiro entre 1 e 90.' });
  if (!Array.isArray(corpo.faixas) || corpo.faixas.length < 1 || corpo.faixas.length > 50) {
    erros.push({ campo: 'faixas', mensagem: 'Informe entre 1 e 50 faixas de peso.' });
    return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique prazo e faixas informados.', erros) };
  }
  corpo.faixas.forEach((f, i) => {
    if (!ehObj(f)) { erros.push({ campo: 'faixas', ponteiro: `/faixas/${i}`, mensagem: 'Cada faixa deve ser um objeto.' }); return; }
    for (const k of Object.keys(f)) if (!CHAVES_FAIXA.has(k)) erros.push({ campo: 'faixas', ponteiro: `/faixas/${i}/${k}`, mensagem: `Campo não permitido na faixa: ${k}.` });
    if (!intEntre(f.pesoMinGramas, 0)) erros.push({ campo: 'faixas', ponteiro: `/faixas/${i}/pesoMinGramas`, mensagem: 'pesoMinGramas deve ser inteiro >= 0.' });
    if (f.pesoMaxGramas !== null && !intEntre(f.pesoMaxGramas, 1)) erros.push({ campo: 'faixas', ponteiro: `/faixas/${i}/pesoMaxGramas`, mensagem: 'pesoMaxGramas deve ser inteiro >= 1 ou nulo.' });
    if (!intEntre(f.valorCentavos, 0)) erros.push({ campo: 'faixas', ponteiro: `/faixas/${i}/valorCentavos`, mensagem: 'valorCentavos deve ser inteiro >= 0.' });
  });
  if (erros.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos da Região de Frete.', erros) };
  const errFaixas = [], faixas = /** @type {Array<{ pesoMinGramas: number, pesoMaxGramas: number | null, valorCentavos: number }>} */ (corpo.faixas);
  if (faixas[0].pesoMinGramas !== 0) errFaixas.push({ campo: 'faixas', ponteiro: '/faixas/0/pesoMinGramas', mensagem: 'A primeira faixa de peso deve começar em 0 g (RN-FRT-07).' });
  faixas.forEach((f, i) => {
    const ultima = i === faixas.length - 1, antMax = i > 0 ? faixas[i - 1].pesoMaxGramas : null;
    if (!ultima && f.pesoMaxGramas === null) errFaixas.push({ campo: 'faixas', ponteiro: `/faixas/${i}/pesoMaxGramas`, mensagem: 'Somente a última faixa pode ter pesoMaxGramas nulo.' });
    else if (!ultima && f.pesoMaxGramas !== null && f.pesoMaxGramas <= f.pesoMinGramas) errFaixas.push({ campo: 'faixas', ponteiro: `/faixas/${i}/pesoMaxGramas`, mensagem: 'pesoMaxGramas deve ser maior que pesoMinGramas.' });
    if (ultima && f.pesoMaxGramas !== null) errFaixas.push({ campo: 'faixas', ponteiro: `/faixas/${i}/pesoMaxGramas`, mensagem: 'A última faixa deve ter pesoMaxGramas nulo (RN-FRT-07).' });
    if (antMax !== null && f.pesoMinGramas > antMax) errFaixas.push({ campo: 'faixas', ponteiro: `/faixas/${i}/pesoMinGramas`, mensagem: `Buraco nas faixas de peso entre ${antMax} g e ${f.pesoMinGramas} g.` });
    if (antMax !== null && f.pesoMinGramas < antMax) errFaixas.push({ campo: 'faixas', ponteiro: `/faixas/${i}/pesoMinGramas`, mensagem: `Sobreposição nas faixas de peso em ${f.pesoMinGramas} g (anterior termina em ${antMax} g).` });
  });
  if (errFaixas.length) return { falha: erroAdmin(400, 'FAIXAS_FRETE_INVALIDAS', 'Faixas de frete inválidas', 'As faixas devem começar em 0 g, ser contínuas sem buraco ou sobreposição e terminar em faixa aberta.', errFaixas) };
  return { prazoEntregaDiasUteis: /** @type {number} */ (corpo.prazoEntregaDiasUteis), faixas };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminFreteAvaliacoes({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const ehListarReg = metodo === 'GET' && rota === '/admin/frete/regioes', mReg = metodo === 'PUT' ? rota.match(RE_REGIAO) : null;
  const ehListarAv = metodo === 'GET' && rota === '/admin/avaliacoes', mOc = metodo === 'POST' ? rota.match(RE_OCULTAR) : null, mEx = metodo === 'POST' ? rota.match(RE_EXIBIR) : null;
  if (!ehListarReg && !mReg && !ehListarAv && !mOc && !mEx) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  if (ehListarReg || mReg) {
    const alvo = garantirRegioesFrete(estado);
    if (ehListarReg) return { status: 200, corpo: { itens: DIGITOS.map((d) => serRegiao(alvo.regioesFrete[d])) } };
    const digito = decodeURIComponent(mReg[1]);
    if (!DIGITO_RE.test(digito)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dígito inválido', 'digitoCep deve ser um dígito de 0 a 9.', [{ campo: 'digitoCep', mensagem: 'Informe um dígito de 0 a 9.' }]);
    const val = validarAtualizarRegiao(corpo);
    if (val.falha) return val.falha;
    const reg = alvo.regioesFrete[digito], antes = serRegiao(reg);
    reg.prazoEntregaDiasUteis = val.prazoEntregaDiasUteis;
    reg.faixas = val.faixas.map((f) => ({ id: proximoUuidAdmin(estado), ...f }));
    const depois = serRegiao(reg);
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'REGIAO_FRETE', entidadeId: reg.id, acao: 'ATUALIZAR', antes, depois }, agoraMs);
    return { status: 200, corpo: depois };
  }
  estado.avaliacoes ??= [];
  if (ehListarAv) {
    const notaRaw = params.get('nota'), prodRaw = params.get('produtoId'), ocRaw = params.get('oculta'), deRaw = params.get('criadoDe'), ateRaw = params.get('criadoAte'), erros = [];
    if (notaRaw !== null && !NOTA_RE.test(notaRaw)) erros.push({ campo: 'nota', mensagem: 'nota deve ser inteiro entre 1 e 5.' });
    if (prodRaw !== null && !UUID_RE.test(prodRaw)) erros.push({ campo: 'produtoId', mensagem: 'produtoId deve ser UUID válido.' });
    if (ocRaw !== null && ocRaw !== 'true' && ocRaw !== 'false') erros.push({ campo: 'oculta', mensagem: 'oculta deve ser true ou false.' });
    const deMs = deRaw !== null ? parseIso(deRaw) : null, ateMs = ateRaw !== null ? parseIso(ateRaw) : null;
    if (deRaw !== null && !Number.isFinite(deMs)) erros.push({ campo: 'criadoDe', mensagem: 'criadoDe deve ser data/hora ISO 8601 válida.' });
    if (ateRaw !== null && !Number.isFinite(ateMs)) erros.push({ campo: 'criadoAte', mensagem: 'criadoAte deve ser data/hora ISO 8601 válida.' });
    if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Filtros inválidos', 'Verifique os filtros informados para avaliações.', erros);
    const filtradas = estado.avaliacoes
      .filter((a) => (notaRaw === null || a.nota === Number(notaRaw)) && (prodRaw === null || a.produtoId === prodRaw) && (ocRaw === null || Boolean(a.oculta) === (ocRaw === 'true')) && (deMs === null || Date.parse(a.criadoEm) >= deMs) && (ateMs === null || Date.parse(a.criadoEm) <= ateMs))
      .slice().sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.id.localeCompare(a.id));
    const pag = paginarAdmin(filtradas, params);
    return pag.falha ? pag.falha : { status: 200, corpo: { itens: pag.itens.map((a) => serAvaliacaoAdmin(estado, a)), page: pag.page, size: pag.size, total: pag.total } };
  }
  const avId = decodeURIComponent((mOc ?? mEx)[1]);
  if (!UUID_RE.test(avId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'avaliacaoId deve ser um UUID válido.');
  const av = /** @type {Record<string, unknown> | undefined} */ (estado.avaliacoes.find((a) => a.id === avId));
  if (!av) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Avaliação não encontrada', 'Avaliação inexistente.');
  const antes = serAvaliacaoAdmin(estado, av), agoraIso = new Date(agoraMs).toISOString();
  if (mOc) {
    if (!ehObj(corpo)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe o motivo da ocultação.', [{ campo: 'motivo', mensagem: 'Motivo é obrigatório.' }]);
    const extras = Object.keys(corpo).filter((k) => !CHAVES_OCULTAR.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
    if (extras.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos na ocultação.', extras);
    const motivo = typeof corpo.motivo === 'string' ? corpo.motivo.trim() : '';
    if (motivo.length < 5 || motivo.length > 500) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Motivo inválido', 'Informe um motivo entre 5 e 500 caracteres.', [{ campo: 'motivo', mensagem: 'Motivo deve ter entre 5 e 500 caracteres.' }]);
    Object.assign(av, { oculta: true, motivoOcultacao: motivo, ocultadaPorNome: auth.usuario.nome, ocultadaEm: agoraIso, atualizadoEm: agoraIso });
  } else Object.assign(av, { oculta: false, motivoOcultacao: null, ocultadaPorNome: null, ocultadaEm: null, atualizadoEm: agoraIso });
  recalcularResumoProduto(estado, String(av.produtoId));
  const depois = serAvaliacaoAdmin(estado, av);
  registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'AVALIACAO', entidadeId: String(av.id), acao: mOc ? 'OCULTAR' : 'EXIBIR', antes, depois }, agoraMs);
  return { status: 200, corpo: depois };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const { rota } = normalizarRotaEQuery(caminho), lerBody = (metodo === 'PUT' && RE_REGIAO.test(rota)) || (metodo === 'POST' && RE_OCULTAR.test(rota));
  if (!lerBody && !((metodo === 'GET' && (rota === '/admin/frete/regioes' || rota === '/admin/avaliacoes')) || (metodo === 'POST' && RE_EXIBIR.test(rota)))) return false;
  let corpo = null;
  if (lerBody) { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; } }
  const saida = manipularAdminFreteAvaliacoes({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
