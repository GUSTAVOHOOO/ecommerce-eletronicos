// Stub stateful de listagem de pedidos, cancelamento e estorno do cliente (Marco 3: UC-COM-05, UC-COM-06, UC-SIS-03, RN-CAN-01/03/05/06, RN-EST-04, RN-PRC-14, D-59, ADR-0007).
import { obterEstadoEstoque } from './stub-carrinho.mjs';
import { garantirEstadoPagamentos } from './stub-pagamentos.mjs';
import { registrarNotificacao } from './stub-m3-notificacoes.mjs';

const STATUS_PEDIDO = new Set(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE', 'CANCELADO']);
const CANCELAVEIS = new Set(['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO']);
const TRANSPORTADORAS = new Set(['CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA']);
const INT_POS_RE = /^[1-9][0-9]*$/, DIA_MS = 86_400_000, HORA_MS = 3_600_000;
const erro = (status, codigo, title, detail, erros = []) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros } });
const proximoUuid = (e) => `90000000-0000-4000-8000-${(e.sequencia++).toString(16).padStart(12, '0')}`;
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semPrefixoV1 = (p) => (p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p);
const antesDe = (iso, refMs, deltaMs) => (iso && Date.parse(iso) <= refMs ? iso : new Date(refMs - deltaMs).toISOString());

function normalizarRotaEQuery(caminho, query) {
  const idx = caminho.indexOf('?'), rota = semPrefixoV1(idx === -1 ? caminho : caminho.slice(0, idx));
  const params = query instanceof URLSearchParams ? query
    : query && typeof query === 'object' ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))
      : new URLSearchParams(idx === -1 ? '' : caminho.slice(idx + 1));
  return { rota, params };
}

function autenticarCliente(headers, estado, agoraMs) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || agoraMs >= reg.expiraEmMs) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erro(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const usuario = estado.usuarios.find((u) => u.id === reg.usuarioId && u.ativo);
  return !usuario ? { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') }
    : usuario.trocaSenhaObrigatoria ? { falha: erro(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') }
      : usuario.papel !== 'CLIENTE' ? { falha: erro(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a clientes.') } : { usuario };
}

function listarPedidosCliente(params, usuario, estado) {
  const statusRaw = params.get('status'), pageRaw = params.get('page'), sizeRaw = params.get('size');
  if (statusRaw !== null && !STATUS_PEDIDO.has(statusRaw)) return erro(400, 'VALIDACAO_ENTRADA', 'Status inválido', 'Informe um status de pedido válido.');
  if ((pageRaw !== null && !INT_POS_RE.test(pageRaw)) || (sizeRaw !== null && !INT_POS_RE.test(sizeRaw))) return erro(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'page e size devem ser inteiros positivos.');
  const page = pageRaw === null ? 1 : Number(pageRaw), size = sizeRaw === null ? 20 : Number(sizeRaw);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(size) || size < 1 || size > 50) return erro(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'Informe page >= 1 e size entre 1 e 50.');
  const filtrados = [...estado.pedidos.values()]
    .filter((r) => r.usuarioId === usuario.id && (!statusRaw || r.pedido.status === statusRaw))
    .sort((a, b) => Date.parse(b.pedido.criadoEm) - Date.parse(a.pedido.criadoEm) || b.pedido.numero - a.pedido.numero);
  const inicio = (page - 1) * size;
  const itens = filtrados.slice(inicio, inicio + size).map(({ pedido: p }) => ({ id: p.id, numero: p.numero, status: p.status, formaPagamento: p.formaPagamento, totalCentavos: p.totalCentavos, totalItens: Math.max(1, p.itens.reduce((s, it) => s + it.quantidade, 0)), prazoPagamentoEm: p.prazoPagamentoEm, criadoEm: p.criadoEm }));
  return { status: 200, corpo: { itens, page, size, total: filtrados.length } };
}

function cancelarPedidoCliente(pedidoId, usuario, estado, agoraMs) {
  const reg = estado.pedidos.get(pedidoId);
  if (!reg || reg.usuarioId !== usuario.id) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.');
  const p = reg.pedido;
  if (p.status === 'CANCELADO') return { status: 200, corpo: p };
  if (!CANCELAVEIS.has(p.status)) return erro(409, 'TRANSICAO_INVALIDA', 'Cancelamento não permitido', 'Pedidos enviados ou entregues não podem ser cancelados.');
  const statusAnterior = p.status, agoraIso = new Date(agoraMs).toISOString();
  p.status = 'CANCELADO'; p.canceladoEm = agoraIso; p.motivoCancelamento = 'Cancelado pelo cliente';
  p.historico.push({ id: proximoUuid(estado), statusAnterior, statusNovo: 'CANCELADO', autorPapel: 'CLIENTE', observacao: p.motivoCancelamento, criadoEm: agoraIso });
  const estoque = obterEstadoEstoque(estado);
  for (const it of [...p.itens].sort((a, b) => a.produtoId.localeCompare(b.produtoId))) estoque.devolver(it.produtoId, it.quantidade);
  if (p.cupomCodigo) estado.usosCupom?.delete(`${reg.usuarioId}:${p.cupomCodigo}`);
  let criouEstorno = false;
  for (const pag of p.pagamentos) {
    if (pag.status === 'PENDENTE') pag.status = 'CANCELADO';
    else if (pag.status === 'APROVADO') {
      const jaEstornado = p.estornos.filter((e) => e.pagamentoId === pag.id).reduce((s, e) => s + e.valorCentavos, 0);
      if (jaEstornado < pag.valorCentavos) {
        p.estornos.push({ id: proximoUuid(estado), pagamentoId: pag.id, valorCentavos: pag.valorCentavos - jaEstornado, status: 'SOLICITADO', motivo: 'Cancelamento do Pedido pelo Cliente', concluidoEm: null, criadoEm: agoraIso });
        criouEstorno = true;
      }
    }
  }
  registrarNotificacao(estado, [reg.usuarioId], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: p.id, numeroPedido: p.numero, statusNovo: 'CANCELADO', titulo: `Pedido #${p.numero} cancelado`, texto: criouEstorno ? 'Seu Pedido foi cancelado e o Estorno foi solicitado pelo mesmo meio de pagamento.' : 'Seu Pedido foi cancelado.', criadoEm: agoraIso }, agoraMs);
  return { status: 200, corpo: p };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, string | number | boolean>, headers?: Record<string, string>, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularPedidosCliente({ metodo, caminho, query, headers = {}, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const ehListar = metodo === 'GET' && rota === '/pedidos';
  const mCancelar = metodo === 'POST' ? rota.match(/^\/pedidos\/([^/]+)\/cancelamento$/) : null;
  if (!ehListar && !mCancelar) return null;
  garantirEstadoPagamentos(estado);
  const auth = autenticarCliente(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  return ehListar ? listarPedidosCliente(params, auth.usuario, estado) : cancelarPedidoCliente(decodeURIComponent(mCancelar[1]), auth.usuario, estado, agoraMs);
}

/** @param {Record<string, unknown> | null} corpo @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {number} [agoraMs] */
export function aplicarCenario(corpo, estado, agoraMs = Date.now()) {
  const tipo = typeof corpo?.tipo === 'string' ? corpo.tipo.trim().toUpperCase() : '';
  if (tipo !== 'ESTORNO_CONCLUIDO' && tipo !== 'PEDIDO_STATUS') return null;
  garantirEstadoPagamentos(estado);
  const reg = typeof corpo?.pedidoId === 'string' ? estado.pedidos.get(corpo.pedidoId) : null;
  if (!reg) return { erro: 'Pedido não encontrado.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
  const p = reg.pedido;
  if (tipo === 'ESTORNO_CONCLUIDO') {
    const estorno = typeof corpo.estornoId === 'string' ? p.estornos.find((e) => e.id === corpo.estornoId) : p.estornos.find((e) => e.status !== 'CONCLUIDO') ?? p.estornos.at(-1);
    if (!estorno) return { erro: 'Estorno não encontrado para o pedido.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
    const pag = p.pagamentos.find((x) => x.id === estorno.pagamentoId);
    if (estorno.status === 'CONCLUIDO') { if (pag) pag.status = 'ESTORNADO'; return { configurado: true, tipo, pedidoId: p.id, estornoId: estorno.id, duplicado: true }; }
    const agoraIso = new Date(agoraMs).toISOString();
    estorno.status = 'CONCLUIDO'; estorno.concluidoEm = agoraIso;
    if (pag) pag.status = 'ESTORNADO';
    registrarNotificacao(estado, [reg.usuarioId], { tipo: 'ESTORNO_CONCLUIDO', pedidoId: p.id, numeroPedido: p.numero, statusNovo: null, titulo: `Estorno do Pedido #${p.numero} concluído`, texto: 'O Estorno do seu Pedido foi concluído pelo mesmo meio de pagamento.', criadoEm: agoraIso }, agoraMs);
    return { configurado: true, tipo, pedidoId: p.id, estornoId: estorno.id, duplicado: false };
  }
  const status = typeof corpo.status === 'string' ? corpo.status.trim().toUpperCase() : '';
  if (!STATUS_PEDIDO.has(status)) return { erro: 'Status de pedido inválido.', status: 400, codigo: 'VALIDACAO_ENTRADA' };
  const diasAtras = corpo.diasAtras === undefined ? 0 : corpo.diasAtras;
  if (typeof diasAtras !== 'number' || !Number.isFinite(diasAtras) || diasAtras < 0) return { erro: 'diasAtras deve ser um número >= 0.', status: 400, codigo: 'VALIDACAO_ENTRADA' };
  const alvoMs = agoraMs - Math.round(diasAtras * DIA_MS), alvoIso = new Date(alvoMs).toISOString(), statusAnterior = p.status;
  p.status = status;
  if (status === 'AGUARDANDO_PAGAMENTO') { p.pagoEm = p.enviadoEm = p.entregueEm = p.canceladoEm = p.motivoCancelamento = p.transportadora = p.codigoRastreio = null; if (diasAtras > 0) p.criadoEm = alvoIso; }
  else if (status === 'PAGO' || status === 'EM_SEPARACAO') { p.pagoEm = alvoIso; p.enviadoEm = p.entregueEm = p.canceladoEm = p.motivoCancelamento = p.transportadora = p.codigoRastreio = null; p.criadoEm = antesDe(p.criadoEm, alvoMs, HORA_MS); }
  else if (status === 'ENVIADO' || status === 'ENTREGUE') {
    p.entregueEm = status === 'ENTREGUE' ? alvoIso : null; p.enviadoEm = status === 'ENVIADO' ? alvoIso : antesDe(p.enviadoEm, alvoMs, DIA_MS);
    p.pagoEm = antesDe(p.pagoEm, Date.parse(p.enviadoEm), HORA_MS); p.criadoEm = antesDe(p.criadoEm, Date.parse(p.pagoEm), HORA_MS);
    p.canceladoEm = p.motivoCancelamento = null;
    p.transportadora = TRANSPORTADORAS.has(corpo.transportadora) ? corpo.transportadora : (p.transportadora ?? 'CORREIOS');
    p.codigoRastreio = typeof corpo.codigoRastreio === 'string' && corpo.codigoRastreio.trim() ? corpo.codigoRastreio.trim() : (p.codigoRastreio ?? `BR${p.numero}0001SP`);
  } else { p.canceladoEm = alvoIso; p.motivoCancelamento ??= 'Cancelado em cenário de teste'; p.criadoEm = antesDe(p.criadoEm, alvoMs, HORA_MS); }
  if (statusAnterior !== status) p.historico.push({ id: proximoUuid(estado), statusAnterior, statusNovo: status, autorPapel: status === 'EM_SEPARACAO' || status === 'ENVIADO' || status === 'ENTREGUE' ? 'OPERADOR_LOGISTICO' : 'SISTEMA', observacao: `Status ajustado para ${status}`, criadoEm: alvoIso });
  return { configurado: true, tipo, pedidoId: p.id, status: p.status };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema }) {
  const rota = semPrefixoV1(caminho);
  if (!(metodo === 'GET' && rota === '/pedidos') && !(metodo === 'POST' && /^\/pedidos\/[^/]+\/cancelamento$/.test(rota))) return false;
  const saida = manipularPedidosCliente({ metodo, caminho, query: url?.searchParams, headers: req.headers, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId);
  return true;
}
