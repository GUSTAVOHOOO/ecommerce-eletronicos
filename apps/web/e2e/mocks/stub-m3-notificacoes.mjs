// Stub stateful de Notificações REST (Marco 3: UC-COM-08, RN-NOT-01..04, D-27, D-59, ADR-0006).
import { garantirEstadoPagamentos, publicarEventoSse } from './stub-pagamentos.mjs';

const NOTIF_PARA_EVENTO = Object.freeze({ STATUS_PEDIDO: 'PEDIDO_STATUS_ALTERADO', PEDIDO_PAGO: 'PEDIDO_STATUS_ALTERADO', PAGAMENTO_RECUSADO: 'PAGAMENTO_RECUSADO', ESTORNO_CONCLUIDO: 'ESTORNO_CONCLUIDO', ESTOQUE_MINIMO: 'ESTOQUE_MINIMO_ATINGIDO', OCORRENCIA_ABERTA: 'OCORRENCIA_ABERTA' });
const EVENTO_PARA_NOTIF = Object.freeze({ PEDIDO_STATUS_ALTERADO: 'STATUS_PEDIDO', PAGAMENTO_RECUSADO: 'PAGAMENTO_RECUSADO', ESTORNO_CONCLUIDO: 'ESTORNO_CONCLUIDO', ESTOQUE_MINIMO_ATINGIDO: 'ESTOQUE_MINIMO', OCORRENCIA_ABERTA: 'OCORRENCIA_ABERTA' });
const INT_POS_RE = /^[1-9][0-9]*$/;
const erro = (status, codigo, title, detail, erros = []) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros } });
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semPrefixoV1 = (p) => (p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p);
export const garantirEstadoNotificacoes = (e) => (garantirEstadoPagamentos(e), (e.notificacoes ??= []), (e.notifSeq ??= 0), e);

function normalizarRotaEQuery(caminho, query) {
  const idx = caminho.indexOf('?'), rota = semPrefixoV1(idx === -1 ? caminho : caminho.slice(0, idx));
  const params = query instanceof URLSearchParams ? query
    : query && typeof query === 'object' ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))
      : new URLSearchParams(idx === -1 ? '' : caminho.slice(idx + 1));
  return { rota, params };
}

function autenticarUsuario(headers, estado, agoraMs) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || agoraMs >= reg.expiraEmMs) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erro(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const usuario = estado.usuarios.find((u) => u.id === reg.usuarioId && u.ativo);
  if (!usuario) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') };
  return usuario.trocaSenhaObrigatoria
    ? { falha: erro(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') }
    : { usuario };
}

function resolverTipoNotificacao(estado, usuarioId, dados) {
  if (dados.tipoNotificacao && dados.tipoNotificacao in NOTIF_PARA_EVENTO) return dados.tipoNotificacao;
  if (dados.tipo in NOTIF_PARA_EVENTO) return dados.tipo;
  if (dados.tipo === 'PEDIDO_STATUS_ALTERADO' && dados.statusNovo === 'PAGO' && estado.usuarios.find((u) => u.id === usuarioId)?.papel === 'OPERADOR_LOGISTICO') return 'PEDIDO_PAGO';
  return EVENTO_PARA_NOTIF[dados.tipo] ?? 'STATUS_PEDIDO';
}

/**
 * @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado
 * @param {string | string[]} usuarioIds
 * @param {{ tipo: string, tipoEvento?: string, tipoNotificacao?: string, titulo: string, texto: string, pedidoId?: string | null, numeroPedido?: number | null, statusNovo?: string | null, produtoId?: string | null, ocorrenciaId?: string | null, criadoEm?: string }} dados
 * @param {number} [agoraMs]
 */
export function registrarNotificacao(estado, usuarioIds, dados, agoraMs = Date.now()) {
  garantirEstadoNotificacoes(estado);
  const unicos = [...new Set((Array.isArray(usuarioIds) ? usuarioIds : [usuarioIds]).filter((id) => typeof id === 'string' && id.length > 0))];
  const criadoEm = dados.criadoEm ?? new Date(agoraMs).toISOString();
  const tipoEvento = dados.tipoEvento ?? NOTIF_PARA_EVENTO[dados.tipo] ?? dados.tipo;
  const criadas = [];
  for (const usuarioId of unicos) {
    const evento = publicarEventoSse(estado, [usuarioId], { tipo: tipoEvento, pedidoId: dados.pedidoId ?? null, numeroPedido: dados.numeroPedido ?? null, statusNovo: dados.statusNovo ?? null, titulo: dados.titulo, texto: dados.texto, criadoEm }, agoraMs);
    const notificacao = { id: evento.notificacaoId, tipo: resolverTipoNotificacao(estado, usuarioId, dados), titulo: dados.titulo, texto: dados.texto, pedidoId: dados.pedidoId ?? null, produtoId: dados.produtoId ?? null, ocorrenciaId: dados.ocorrenciaId ?? null, lidaEm: null, criadoEm };
    estado.notificacoes.push({ usuarioId, ordem: ++estado.notifSeq, notificacao });
    criadas.push({ ...notificacao });
  }
  return criadas;
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, string | number | boolean>, headers?: Record<string, string>, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularNotificacoes({ metodo, caminho, query, headers = {}, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  if (rota === '/notificacoes/stream') return null;
  const ehListar = metodo === 'GET' && rota === '/notificacoes';
  const ehLerTodas = metodo === 'POST' && rota === '/notificacoes/leitura-todas';
  const mLerUma = metodo === 'PATCH' ? rota.match(/^\/notificacoes\/([^/]+)\/leitura$/) : null;
  if (!ehListar && !ehLerTodas && !mLerUma) return null;

  garantirEstadoNotificacoes(estado);
  const auth = autenticarUsuario(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;

  if (ehListar) {
    const apenasRaw = params.get('apenasNaoLidas'), pageRaw = params.get('page'), sizeRaw = params.get('size');
    if (apenasRaw !== null && apenasRaw !== 'true' && apenasRaw !== 'false') return erro(400, 'VALIDACAO_ENTRADA', 'Parâmetro inválido', 'apenasNaoLidas deve ser booleano.');
    if ((pageRaw !== null && !INT_POS_RE.test(pageRaw)) || (sizeRaw !== null && !INT_POS_RE.test(sizeRaw))) return erro(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'page e size devem ser inteiros positivos.');
    const page = pageRaw === null ? 1 : Number(pageRaw), size = sizeRaw === null ? 20 : Number(sizeRaw);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(size) || size < 1 || size > 50) return erro(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'Informe page >= 1 e size entre 1 e 50.');
    const doUsuario = estado.notificacoes.filter((x) => x.usuarioId === auth.usuario.id);
    const totalNaoLidas = doUsuario.filter((x) => x.notificacao.lidaEm === null).length;
    const filtradas = (apenasRaw === 'true' ? doUsuario.filter((x) => x.notificacao.lidaEm === null) : doUsuario)
      .slice()
      .sort((a, b) => Date.parse(b.notificacao.criadoEm) - Date.parse(a.notificacao.criadoEm) || b.ordem - a.ordem);
    const inicio = (page - 1) * size;
    return { status: 200, corpo: { itens: filtradas.slice(inicio, inicio + size).map((x) => ({ ...x.notificacao })), page, size, total: filtradas.length, totalNaoLidas } };
  }

  if (ehLerTodas) {
    const agoraIso = new Date(agoraMs).toISOString();
    for (const item of estado.notificacoes) if (item.usuarioId === auth.usuario.id && item.notificacao.lidaEm === null) item.notificacao.lidaEm = agoraIso;
    return { status: 204, corpo: null };
  }

  const reg = estado.notificacoes.find((x) => x.notificacao.id === decodeURIComponent(mLerUma[1]) && x.usuarioId === auth.usuario.id);
  if (!reg) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Notificação não encontrada', 'Notificação inexistente.');
  if (reg.notificacao.lidaEm === null) reg.notificacao.lidaEm = new Date(agoraMs).toISOString();
  return { status: 200, corpo: { ...reg.notificacao } };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema }) {
  if (semPrefixoV1(caminho) === '/notificacoes/stream') return false;
  const saida = manipularNotificacoes({ metodo, caminho, query: url?.searchParams, headers: req.headers, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else if (saida.status === 204) { res.writeHead(204, { 'X-Correlation-Id': correlationId }); res.end(); }
  else enviarJson(res, saida.status, saida.corpo, correlationId);
  return true;
}
