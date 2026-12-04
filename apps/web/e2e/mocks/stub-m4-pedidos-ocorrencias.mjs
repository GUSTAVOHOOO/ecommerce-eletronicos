// Stub stateful Admin: Pedidos, Cancelamento com motivo e Ocorrências (UC-ADM-08, UC-ADM-09, RN-LOG-02..04, RN-LOG-06, RN-CAN-02..06, D-17, D-19, D-57, P-43).
import { obterEstadoEstoque } from './stub-carrinho.mjs';
import { garantirEstadoLogistica, listarOcorrenciasPedido, pedidoAtrasado, temOcorrenciaAberta } from './stub-m3-logistica.mjs';
import { registrarNotificacao } from './stub-m3-notificacoes.mjs';
import { autenticarAdmin, erroAdmin, paginarAdmin, proximoUuidAdmin, registrarAuditoria } from './stub-m4-categorias-painel.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, INT_POS_RE = /^[1-9][0-9]*$/, ISO_DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const STATUS_PEDIDO = new Set(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']), CANCELAVEIS = new Set(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO']), STATUS_LIBERAR = new Set(['PAGO', 'EM_SEPARACAO']);
const STATUS_OC = new Set(['ABERTA', 'RESOLVIDA']), TIPOS_OC = new Set(['ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO']), RESOLUCOES = new Set(['SEPARACAO_LIBERADA', 'PEDIDO_CANCELADO']);
const CHAVES_CANCELAR = new Set(['motivo']), CHAVES_RESOLVER = new Set(['resolucao', 'observacao']), CHAVES_PROB = new Set(['status', 'codigo', 'title', 'detail', 'erros']);
const RE_PED_ID = /^\/admin\/pedidos\/([^/]+)$/, RE_PED_CANC = /^\/admin\/pedidos\/([^/]+)\/cancelamento$/, RE_OC_ID = /^\/admin\/ocorrencias\/([^/]+)$/, RE_OC_RES = /^\/admin\/ocorrencias\/([^/]+)\/resolucao$/;
const ehObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v)), parseIso = (v) => (typeof v === 'string' && ISO_DT_RE.test(v) ? Date.parse(v) : NaN), normTexto = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), temEstornoComFalha = (p) => (p.estornos ?? []).some((e) => e.status === 'FALHOU');
const normalizarRotaEQuery = (caminho, query) => { const i = caminho.indexOf('?'), b = i === -1 ? caminho : caminho.slice(0, i), rota = b === '/v1' ? '/' : b.startsWith('/v1/') ? b.slice(3) : b; return { rota, params: query instanceof URLSearchParams ? query : ehObj(query) ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) : new URLSearchParams(i === -1 ? '' : caminho.slice(i + 1)) }; };
const validarObj = (c, set) => (!ehObj(c) ? [{ campo: '<raiz>', mensagem: 'Corpo JSON deve ser um objeto.' }] : Object.keys(c).filter((k) => !set.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` })));
const resolverCliente = (e, reg) => { const u = e.usuarios.find((x) => x.id === reg.usuarioId) ?? null, email = u?.email ?? null; return { u, resumo: { id: u?.id ?? reg.usuarioId, nome: u?.nome ?? reg.clienteNome ?? 'Cliente', email, anonimizado: Boolean(u?.anonimizado || !email) } }; };
const montarResumoPedido = (e, reg, ms) => { const p = reg.pedido, { resumo } = resolverCliente(e, reg); return { id: p.id, numero: p.numero, status: p.status, clienteId: reg.usuarioId, clienteNome: resumo.nome, totalCentavos: p.totalCentavos, atrasado: pedidoAtrasado(p, ms), temOcorrenciaAberta: temOcorrenciaAberta(e, p.id), temEstornoComFalha: temEstornoComFalha(p), criadoEm: p.criadoEm, pagoEm: p.pagoEm ?? null }; };
const montarDetalhePedido = (e, reg, ms) => { const p = reg.pedido, { resumo } = resolverCliente(e, reg); return { ...p, enderecoEntrega: p.enderecoEntrega ? { ...p.enderecoEntrega } : p.enderecoEntrega, itens: (p.itens ?? []).map((i) => ({ ...i })), historico: (p.historico ?? []).map((h) => ({ ...h })), pagamentos: (p.pagamentos ?? []).map((pg) => ({ ...pg })), estornos: (p.estornos ?? []).map((x) => ({ ...x })), cliente: resumo, atrasado: pedidoAtrasado(p, ms), ocorrencias: listarOcorrenciasPedido(e, p.id) }; };
const correspondeBuscaPedido = (e, reg, termoRaw) => { const termo = normTexto(termoRaw); if (!termo) return true; const { u, resumo } = resolverCliente(e, reg), dig = termo.replace(/\D/g, ''), numTermo = termo.replace(/^#/, ''); return normTexto(resumo.nome).includes(termo) || normTexto(resumo.email ?? '').includes(termo) || (dig.length > 0 && String(u?.cpf ?? '').includes(dig)) || (numTermo.length > 0 && String(reg.pedido.numero).includes(numTermo)); };
function aplicarCancelamentoPedido(estado, reg, autor, motivo, agoraMs) {
  const p = reg.pedido, statusAnterior = p.status, agoraIso = new Date(agoraMs).toISOString(), estoque = obterEstadoEstoque(estado);
  Object.assign(p, { status: 'CANCELADO', canceladoEm: agoraIso, motivoCancelamento: motivo });
  (p.historico ??= []).push({ id: proximoUuidAdmin(estado), statusAnterior, statusNovo: 'CANCELADO', autorPapel: 'ADMINISTRADOR', observacao: motivo, criadoEm: agoraIso });
  for (const it of [...(p.itens ?? [])].sort((a, b) => a.produtoId.localeCompare(b.produtoId))) estoque.devolver(it.produtoId, it.quantidade);
  if (p.cupomCodigo) {
    estado.usosCupom?.delete(`${reg.usuarioId}:${p.cupomCodigo}`); estado.usosCupom?.delete(`${reg.usuarioId}:${String(p.cupomCodigo).toUpperCase()}`);
    const histCupom = /** @type {Array<{ pedidoId: string, devolvidoEm: string | null }> | undefined} */ (/** @type {Record<string, unknown>} */ (estado).historicoUsosCupom);
    const uso = histCupom?.find((u) => u.pedidoId === p.id && !u.devolvidoEm); if (uso) uso.devolvidoEm = agoraIso;
  }
  let criouEstorno = false; p.estornos ??= [];
  for (const pag of p.pagamentos ?? []) {
    if (pag.status === 'PENDENTE') pag.status = 'CANCELADO';
    else if (pag.status === 'APROVADO') {
      const ja = p.estornos.filter((x) => x.pagamentoId === pag.id).reduce((s, x) => s + x.valorCentavos, 0);
      if (ja < pag.valorCentavos) { p.estornos.push({ id: proximoUuidAdmin(estado), pagamentoId: pag.id, valorCentavos: pag.valorCentavos - ja, status: 'SOLICITADO', motivo, concluidoEm: null, criadoEm: agoraIso }); criouEstorno = true; }
    }
  }
  registrarNotificacao(estado, [reg.usuarioId], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: p.id, numeroPedido: p.numero, statusNovo: 'CANCELADO', titulo: `Pedido #${p.numero} cancelado`, texto: criouEstorno ? `Seu Pedido foi cancelado pela loja (${motivo}) e o Estorno foi solicitado pelo mesmo meio de pagamento.` : `Seu Pedido foi cancelado pela loja (${motivo}).`, criadoEm: agoraIso }, agoraMs);
  registrarAuditoria(estado, { autorId: autor.id, entidade: 'PEDIDO', entidadeId: p.id, acao: 'CANCELAR', antes: { status: statusAnterior }, depois: { status: 'CANCELADO', motivo, criouEstorno } }, agoraMs);
}
/** @param {Record<string, unknown> | null} corpo @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {number} [agoraMs] */
export function aplicarCenario(corpo, estado, agoraMs = Date.now()) {
  const tipo = typeof corpo?.tipo === 'string' ? corpo.tipo.trim().toUpperCase() : '';
  if (tipo !== 'ESTORNO_FALHA' && tipo !== 'OCORRENCIA_JA_RESOLVIDA' && tipo !== 'OCORRENCIA_CONCORRENTE') return null;
  garantirEstadoLogistica(estado);
  const agoraIso = new Date(agoraMs).toISOString();
  if (tipo === 'ESTORNO_FALHA') {
    const reg = typeof corpo.pedidoId === 'string' ? estado.pedidos.get(corpo.pedidoId) : null;
    if (!reg) return { erro: 'Pedido não encontrado.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
    const p = reg.pedido, motivo = typeof corpo.motivo === 'string' && corpo.motivo.trim() ? corpo.motivo.trim() : 'Falha no gateway ao processar estorno'; p.estornos ??= [];
    let est = typeof corpo.estornoId === 'string' ? p.estornos.find((e) => e.id === corpo.estornoId) : p.estornos.find((e) => e.status !== 'CONCLUIDO') ?? p.estornos.at(-1);
    if (est) { est.status = 'FALHOU'; est.concluidoEm = null; if (typeof corpo.motivo === 'string' && corpo.motivo.trim()) est.motivo = motivo; }
    else {
      const pagId = p.pagamentos?.find((x) => x.status === 'APROVADO')?.id ?? p.pagamentos?.[0]?.id ?? proximoUuidAdmin(estado);
      const valor = typeof corpo.valorCentavos === 'number' && Number.isSafeInteger(corpo.valorCentavos) && corpo.valorCentavos >= 1 ? corpo.valorCentavos : Math.max(1, p.totalCentavos ?? 1);
      est = { id: proximoUuidAdmin(estado), pagamentoId: pagId, valorCentavos: valor, status: 'FALHOU', motivo, concluidoEm: null, criadoEm: agoraIso }; p.estornos.push(est);
    }
    return { configurado: true, tipo, pedidoId: p.id, estornoId: est.id, status: est.status };
  }
  const oc = typeof corpo.ocorrenciaId === 'string' ? estado.ocorrencias.find((o) => o.id === corpo.ocorrenciaId)
    : typeof corpo.pedidoId === 'string' ? (estado.ocorrencias.find((o) => o.pedidoId === corpo.pedidoId && o.status === 'ABERTA') ?? estado.ocorrencias.findLast((o) => o.pedidoId === corpo.pedidoId)) : null;
  if (!oc) return { erro: 'Ocorrência não encontrada.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
  const resolucao = corpo.resolucao === undefined ? 'SEPARACAO_LIBERADA' : corpo.resolucao;
  if (typeof resolucao !== 'string' || !RESOLUCOES.has(resolucao)) return { erro: 'Resolução inválida.', status: 400, codigo: 'VALIDACAO_ENTRADA' };
  const obs = typeof corpo.observacao === 'string' && corpo.observacao.trim() ? corpo.observacao.trim() : 'Resolvida concorrentemente por outro administrador';
  const adminOutro = estado.usuarios.find((u) => u.papel === 'ADMINISTRADOR');
  Object.assign(oc, { status: 'RESOLVIDA', resolucao, observacaoResolucao: obs, resolvidaPorId: typeof corpo.resolvidaPorId === 'string' ? corpo.resolvidaPorId : (adminOutro?.id ?? proximoUuidAdmin(estado)), resolvidaPorNome: typeof corpo.resolvidaPorNome === 'string' && corpo.resolvidaPorNome.trim() ? corpo.resolvidaPorNome.trim() : 'Outro Administrador', resolvidaEm: agoraIso });
  return { configurado: true, tipo, ocorrenciaId: oc.id, status: oc.status, resolucao: oc.resolucao, resolvidaEm: oc.resolvidaEm };
}
/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminPedidosOcorrencias({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const ehListPed = metodo === 'GET' && rota === '/admin/pedidos', mDetPed = metodo === 'GET' ? rota.match(RE_PED_ID) : null, mCancPed = metodo === 'POST' ? rota.match(RE_PED_CANC) : null;
  const ehListOc = metodo === 'GET' && rota === '/admin/ocorrencias', mDetOc = metodo === 'GET' ? rota.match(RE_OC_ID) : null, mResOc = metodo === 'POST' ? rota.match(RE_OC_RES) : null;
  if (!ehListPed && !mDetPed && !mCancPed && !ehListOc && !mDetOc && !mResOc) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs); if (auth.falha) return auth.falha;
  garantirEstadoLogistica(estado);
  if (ehListPed) {
    const st = params.get('status'), deRaw = params.get('criadoDe'), ateRaw = params.get('criadoAte'), numRaw = params.get('numero'), cliBusca = params.get('clienteBusca'), qRaw = params.get('q'), atr = params.get('atrasado'), ocAb = params.get('ocorrenciaAberta'), estFalha = params.get('estornoComFalha'), erros = [], deMs = deRaw !== null ? parseIso(deRaw) : null, ateMs = ateRaw !== null ? parseIso(ateRaw) : null;
    if (st !== null && !STATUS_PEDIDO.has(st)) erros.push({ campo: 'status', mensagem: 'Status de pedido inválido.' });
    if (deRaw !== null && !Number.isFinite(deMs)) erros.push({ campo: 'criadoDe', mensagem: 'criadoDe deve ser ISO 8601 válido.' });
    if (ateRaw !== null && !Number.isFinite(ateMs)) erros.push({ campo: 'criadoAte', mensagem: 'criadoAte deve ser ISO 8601 válido.' });
    if (numRaw !== null && !INT_POS_RE.test(numRaw)) erros.push({ campo: 'numero', mensagem: 'numero deve ser inteiro positivo.' });
    if (cliBusca !== null && cliBusca.length > 120) erros.push({ campo: 'clienteBusca', mensagem: 'clienteBusca excede 120 caracteres.' });
    if (qRaw !== null && qRaw.length > 120) erros.push({ campo: 'q', mensagem: 'q excede 120 caracteres.' });
    for (const [k, v] of [['atrasado', atr], ['ocorrenciaAberta', ocAb], ['estornoComFalha', estFalha]]) if (v !== null && v !== 'true' && v !== 'false') erros.push({ campo: k, mensagem: `${k} deve ser true ou false.` });
    if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Filtros inválidos', 'Verifique os filtros de pedidos.', erros);
    const filtrados = [...estado.pedidos.values()].filter((reg) => { const p = reg.pedido; return (st === null || p.status === st) && (deMs === null || Date.parse(p.criadoEm) >= deMs) && (ateMs === null || Date.parse(p.criadoEm) <= ateMs) && (numRaw === null || p.numero === Number(numRaw)) && (cliBusca === null || correspondeBuscaPedido(estado, reg, cliBusca)) && (qRaw === null || correspondeBuscaPedido(estado, reg, qRaw)) && (atr === null || pedidoAtrasado(p, agoraMs) === (atr === 'true')) && (ocAb === null || temOcorrenciaAberta(estado, p.id) === (ocAb === 'true')) && (estFalha === null || temEstornoComFalha(p) === (estFalha === 'true')); }).sort((a, b) => Date.parse(b.pedido.criadoEm) - Date.parse(a.pedido.criadoEm) || b.pedido.numero - a.pedido.numero);
    const pag = paginarAdmin(filtrados, params);
    return pag.falha ? pag.falha : { status: 200, corpo: { itens: pag.itens.map((reg) => montarResumoPedido(estado, reg, agoraMs)), page: pag.page, size: pag.size, total: pag.total } };
  }
  if (mDetPed || mCancPed) {
    const pedId = decodeURIComponent((mDetPed ?? mCancPed)[1]);
    if (!UUID_RE.test(pedId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'pedidoId deve ser um UUID válido.');
    if (mCancPed) {
      const erros = validarObj(corpo, CHAVES_CANCELAR), motivo = typeof corpo?.motivo === 'string' ? corpo.motivo.trim() : '';
      if (!erros.length && (typeof corpo.motivo !== 'string' || motivo.length < 5 || motivo.length > 500)) erros.push({ campo: 'motivo', mensagem: 'Motivo obrigatório entre 5 e 500 caracteres (RN-CAN-02).' });
      if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Motivo inválido', 'Informe o motivo do cancelamento entre 5 e 500 caracteres.', erros);
      const reg = estado.pedidos.get(pedId);
      if (!reg) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.');
      if (!CANCELAVEIS.has(reg.pedido.status)) return erroAdmin(409, 'TRANSICAO_INVALIDA', 'Cancelamento não permitido', 'Pedidos enviados, entregues ou já cancelados não podem ser cancelados.');
      aplicarCancelamentoPedido(estado, reg, auth.usuario, motivo, agoraMs);
      return { status: 200, corpo: montarDetalhePedido(estado, reg, agoraMs) };
    }
    const reg = estado.pedidos.get(pedId);
    return reg ? { status: 200, corpo: montarDetalhePedido(estado, reg, agoraMs) } : erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.');
  }
  if (ehListOc) {
    const st = params.get('status'), tp = params.get('tipo'), pedId = params.get('pedidoId'), erros = [];
    if (st !== null && !STATUS_OC.has(st)) erros.push({ campo: 'status', mensagem: 'status deve ser ABERTA ou RESOLVIDA.' });
    if (tp !== null && !TIPOS_OC.has(tp)) erros.push({ campo: 'tipo', mensagem: 'Tipo de ocorrência inválido.' });
    if (pedId !== null && !UUID_RE.test(pedId)) erros.push({ campo: 'pedidoId', mensagem: 'pedidoId deve ser UUID válido.' });
    if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Filtros inválidos', 'Verifique os filtros de ocorrências.', erros);
    const lista = estado.ocorrencias.filter((o) => (st === null || o.status === st) && (tp === null || o.tipo === tp) && (pedId === null || o.pedidoId === pedId)).slice().sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.id.localeCompare(a.id));
    const pag = paginarAdmin(lista, params);
    return pag.falha ? pag.falha : { status: 200, corpo: { itens: pag.itens.map((o) => ({ ...o })), page: pag.page, size: pag.size, total: pag.total } };
  }
  const ocId = decodeURIComponent((mDetOc ?? mResOc)[1]);
  if (!UUID_RE.test(ocId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'ocorrenciaId deve ser um UUID válido.');
  if (mDetOc) { const oc = estado.ocorrencias.find((o) => o.id === ocId); return oc ? { status: 200, corpo: { ...oc } } : erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Ocorrência não encontrada', 'Ocorrência inexistente.'); }
  const erros = validarObj(corpo, CHAVES_RESOLVER), obs = typeof corpo?.observacao === 'string' ? corpo.observacao.trim() : '';
  if (!erros.length) {
    if (typeof corpo.resolucao !== 'string' || !RESOLUCOES.has(corpo.resolucao)) erros.push({ campo: 'resolucao', mensagem: 'resolucao deve ser SEPARACAO_LIBERADA ou PEDIDO_CANCELADO.' });
    if (typeof corpo.observacao !== 'string' || obs.length < 5 || obs.length > 500) erros.push({ campo: 'observacao', mensagem: 'Observação/motivo obrigatório entre 5 e 500 caracteres.' });
  }
  if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique a resolução e observação informadas.', erros);
  const oc = estado.ocorrencias.find((o) => o.id === ocId);
  if (!oc) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Ocorrência não encontrada', 'Ocorrência inexistente.');
  if (oc.status === 'RESOLVIDA') return erroAdmin(409, 'OCORRENCIA_JA_RESOLVIDA', 'Ocorrência já resolvida', 'Esta Ocorrência já foi resolvida por outro Administrador.', [], { resolucao: oc.resolucao ?? 'SEPARACAO_LIBERADA', resolvidaEm: oc.resolvidaEm ?? new Date(agoraMs).toISOString() });
  const reg = estado.pedidos.get(oc.pedidoId); if (!reg) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido da ocorrência inexistente.');
  const resolucao = /** @type {'SEPARACAO_LIBERADA' | 'PEDIDO_CANCELADO'} */ (corpo.resolucao);
  if (resolucao === 'SEPARACAO_LIBERADA' && !STATUS_LIBERAR.has(reg.pedido.status)) return erroAdmin(409, 'TRANSICAO_INVALIDA', 'Transição inválida', 'Somente pedidos Pagos ou Em Separação podem ter separação liberada.');
  if (resolucao === 'PEDIDO_CANCELADO' && !CANCELAVEIS.has(reg.pedido.status)) return erroAdmin(409, 'TRANSICAO_INVALIDA', 'Cancelamento não permitido', 'Este Pedido não permite mais cancelamento.');
  const antes = { ...oc }, agoraIso = new Date(agoraMs).toISOString();
  Object.assign(oc, { status: 'RESOLVIDA', resolucao, observacaoResolucao: obs, resolvidaPorId: auth.usuario.id, resolvidaPorNome: auth.usuario.nome, resolvidaEm: agoraIso });
  if (resolucao === 'SEPARACAO_LIBERADA') (reg.pedido.historico ??= []).push({ id: proximoUuidAdmin(estado), statusAnterior: reg.pedido.status, statusNovo: reg.pedido.status, autorPapel: 'ADMINISTRADOR', observacao: `Ocorrência resolvida (separação liberada): ${obs}`, criadoEm: agoraIso });
  else aplicarCancelamentoPedido(estado, reg, auth.usuario, obs, agoraMs);
  registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'OCORRENCIA', entidadeId: oc.id, acao: 'RESOLVER', antes, depois: { ...oc } }, agoraMs);
  return { status: 200, corpo: { ...oc } };
}
export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const { rota } = normalizarRotaEQuery(caminho), lerBody = metodo === 'POST' && (RE_PED_CANC.test(rota) || RE_OC_RES.test(rota));
  if (!lerBody && !(metodo === 'GET' && (rota === '/admin/pedidos' || rota === '/admin/ocorrencias' || RE_PED_ID.test(rota) || RE_OC_ID.test(rota)))) return false;
  let corpo = null;
  if (lerBody) { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; } }
  const saida = manipularAdminPedidosOcorrencias({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema && Object.keys(saida.corpo).some((k) => !CHAVES_PROB.has(k))) enviarJson(res, saida.status, { type: `https://loja-eletronicos.local/erros/${saida.corpo.codigo.toLowerCase().replace(/_/g, '-')}`, instance, correlationId, ...saida.corpo }, correlationId, { 'Content-Type': 'application/problem+json' });
  else if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
