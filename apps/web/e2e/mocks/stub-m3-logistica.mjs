// Stub stateful de Logística: fila FIFO, detalhe e iniciar separação (Marco 3: UC-LOG-01, UC-LOG-02, RN-LOG-01, RN-LOG-02, RN-LOG-06, D-17, D-28).
import { garantirEstadoNotificacoes, registrarNotificacao } from './stub-m3-notificacoes.mjs';

const DIA_MS = 24 * 60 * 60 * 1000, INT_POS_RE = /^[1-9][0-9]*$/;
const STATUS_FILA = new Set(['PAGO', 'EM_SEPARACAO']), STATUS_FILTRO = new Set(['PAGO', 'EM_SEPARACAO', 'ENVIADO']);
const FMT_DATA_SP = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semPrefixoV1 = (p) => (p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p);
export const erroLogistica = (status, codigo, title, detail, erros = []) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros } });
export const proximoUuidLogistica = (e) => `90000000-0000-4000-8000-${(e.sequencia++).toString(16).padStart(12, '0')}`;
export const garantirEstadoLogistica = (e) => (garantirEstadoNotificacoes(e), (e.ocorrencias ??= []), e);

function normalizarRotaEQuery(caminho, query) {
  const idx = caminho.indexOf('?'), rota = semPrefixoV1(idx === -1 ? caminho : caminho.slice(0, idx));
  const params = query instanceof URLSearchParams ? query
    : query && typeof query === 'object' ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))
      : new URLSearchParams(idx === -1 ? '' : caminho.slice(idx + 1));
  return { rota, params };
}

function diaSp(ms) {
  const p = Object.fromEntries(FMT_DATA_SP.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day);
}

/** @param {string | number | null | undefined} inicioIso @param {number} [fimMs] */
export function diasUteisEntre(inicioIso, fimMs = Date.now()) {
  const ini = typeof inicioIso === 'string' ? Date.parse(inicioIso) : Number(inicioIso);
  if (!Number.isFinite(ini) || !Number.isFinite(fimMs) || fimMs <= ini) return 0;
  const dIni = diaSp(ini), dFim = diaSp(fimMs);
  let dias = 0;
  for (let cur = dIni + DIA_MS; cur <= dFim; cur += DIA_MS) {
    const dow = new Date(cur).getUTCDay();
    if (dow !== 0 && dow !== 6) dias += 1;
  }
  return dias;
}

export const pedidoAtrasado = (pedido, agoraMs = Date.now()) => Boolean(STATUS_FILA.has(pedido.status) && pedido.pagoEm && diasUteisEntre(pedido.pagoEm, agoraMs) > 2);
export const listarOcorrenciasPedido = (estado, pedidoId) => garantirEstadoLogistica(estado).ocorrencias.filter((o) => o.pedidoId === pedidoId).map((o) => ({ ...o }));
export const temOcorrenciaAberta = (estado, pedidoId) => garantirEstadoLogistica(estado).ocorrencias.some((o) => o.pedidoId === pedidoId && o.status === 'ABERTA');

/** @param {Record<string, string>} headers @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {number} [agoraMs] */
export function autenticarOperador(headers, estado, agoraMs = Date.now()) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erroLogistica(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || agoraMs >= reg.expiraEmMs) return { falha: erroLogistica(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erroLogistica(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const usuario = estado.usuarios.find((u) => u.id === reg.usuarioId && u.ativo);
  if (!usuario) return { falha: erroLogistica(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') };
  if (usuario.trocaSenhaObrigatoria) return { falha: erroLogistica(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') };
  if (usuario.papel !== 'OPERADOR_LOGISTICO') return { falha: erroLogistica(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a operadores logísticos.') };
  return { usuario };
}

export function buscarPedidoOperacao(estado, pedidoId) {
  garantirEstadoLogistica(estado);
  const reg = estado.pedidos.get(pedidoId);
  return reg ? { reg } : { falha: erroLogistica(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.') };
}

const montarResumoOperacao = (estado, p, agoraMs) => ({
  id: p.id, numero: p.numero, status: p.status, totalItens: Math.max(1, p.itens.reduce((acc, it) => acc + it.quantidade, 0)),
  itens: p.itens.map((it) => ({ nomeProduto: it.produtoNome, quantidade: it.quantidade })), cidade: p.enderecoEntrega.cidade, uf: p.enderecoEntrega.uf, cep: String(p.enderecoEntrega.cep).replace(/\D/g, '').padStart(8, '0').slice(-8),
  pagoEm: p.pagoEm ?? null, enviadoEm: p.enviadoEm ?? null, atrasado: pedidoAtrasado(p, agoraMs),
  temOcorrenciaAberta: temOcorrenciaAberta(estado, p.id), transportadora: p.transportadora ?? null, codigoRastreio: p.codigoRastreio ?? null,
});

export const montarDetalheOperacao = (estado, p, agoraMs = Date.now()) => ({
  id: p.id, numero: p.numero, status: p.status, atrasado: pedidoAtrasado(p, agoraMs),
  pagoEm: p.pagoEm ?? null, enviadoEm: p.enviadoEm ?? null, entregueEm: p.entregueEm ?? null,
  prazoEntregaDiasUteis: p.prazoEntregaDiasUteis, transportadora: p.transportadora ?? null, codigoRastreio: p.codigoRastreio ?? null,
  enderecoEntrega: { ...p.enderecoEntrega }, itens: p.itens.map((i) => ({ ...i })),
  historico: p.historico.map((h) => ({ ...h })), ocorrencias: listarOcorrenciasPedido(estado, p.id),
});

/** @param {Record<string, unknown> | null} corpo @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {number} [agoraMs] */
export function aplicarCenario(corpo, estado, agoraMs = Date.now()) {
  if (typeof corpo?.tipo !== 'string' || corpo.tipo.trim().toUpperCase() !== 'PEDIDO_ATRASADO') return null;
  garantirEstadoLogistica(estado);
  const reg = typeof corpo.pedidoId === 'string' ? estado.pedidos.get(corpo.pedidoId) : null;
  if (!reg) return { erro: 'Pedido não encontrado.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
  const diasUteis = corpo.diasUteis === undefined ? 3 : corpo.diasUteis;
  if (!Number.isInteger(diasUteis) || diasUteis < 1) return { erro: 'diasUteis deve ser inteiro positivo.', status: 400, codigo: 'VALIDACAO_ENTRADA' };
  let cur = diaSp(agoraMs), faltam = diasUteis;
  while (faltam > 0) { const dow = new Date(cur).getUTCDay(); if (dow !== 0 && dow !== 6) faltam -= 1; cur -= DIA_MS; }
  reg.pedido.pagoEm = new Date(cur + 15 * 3600_000).toISOString();
  return { configurado: true, tipo: 'PEDIDO_ATRASADO', pedidoId: reg.pedido.id, pagoEm: reg.pedido.pagoEm, diasUteis };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, string | number | boolean>, headers?: Record<string, string>, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularLogistica({ metodo, caminho, query, headers = {}, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const ehListar = metodo === 'GET' && rota === '/operacao/pedidos';
  const mDet = metodo === 'GET' ? rota.match(/^\/operacao\/pedidos\/([^/]+)$/) : null;
  const mSep = metodo === 'POST' ? rota.match(/^\/operacao\/pedidos\/([^/]+)\/separacao$/) : null;
  if (!ehListar && !mDet && !mSep) return null;
  garantirEstadoLogistica(estado);
  const auth = autenticarOperador(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;

  if (ehListar) {
    const st = params.get('status'), atr = params.get('atrasado'), oc = params.get('ocorrenciaAberta'), pRaw = params.get('page'), sRaw = params.get('size');
    if (st !== null && !STATUS_FILTRO.has(st)) return erroLogistica(400, 'VALIDACAO_ENTRADA', 'Status inválido', 'Informe PAGO, EM_SEPARACAO ou ENVIADO.');
    if ((atr !== null && atr !== 'true' && atr !== 'false') || (oc !== null && oc !== 'true' && oc !== 'false')) return erroLogistica(400, 'VALIDACAO_ENTRADA', 'Filtro inválido', 'atrasado e ocorrenciaAberta devem ser booleanos.');
    if ((pRaw !== null && !INT_POS_RE.test(pRaw)) || (sRaw !== null && !INT_POS_RE.test(sRaw))) return erroLogistica(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'page e size devem ser inteiros positivos.');
    const page = pRaw === null ? 1 : Number(pRaw), size = sRaw === null ? 20 : Number(sRaw);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(size) || size < 1 || size > 50) return erroLogistica(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'Informe page >= 1 e size entre 1 e 50.');
    const resumos = [...estado.pedidos.values()].map((r) => r.pedido)
      .filter((p) => (st !== null ? p.status === st : STATUS_FILA.has(p.status)))
      .sort((a, b) => Date.parse(a.pagoEm ?? a.criadoEm) - Date.parse(b.pagoEm ?? b.criadoEm) || a.numero - b.numero)
      .map((p) => montarResumoOperacao(estado, p, agoraMs))
      .filter((i) => (atr === null || i.atrasado === (atr === 'true')) && (oc === null || i.temOcorrenciaAberta === (oc === 'true')));
    const inicio = (page - 1) * size;
    return { status: 200, corpo: { itens: resumos.slice(inicio, inicio + size), page, size, total: resumos.length } };
  }

  const busca = buscarPedidoOperacao(estado, decodeURIComponent((mDet ?? mSep)[1]));
  if (busca.falha) return busca.falha;
  const { reg } = busca, pedido = reg.pedido;
  if (mDet) return { status: 200, corpo: montarDetalheOperacao(estado, pedido, agoraMs) };
  if (pedido.status !== 'PAGO') return erroLogistica(409, 'TRANSICAO_INVALIDA', 'Transição inválida', 'Somente pedidos em Pago podem iniciar separação.');
  if (temOcorrenciaAberta(estado, pedido.id)) return erroLogistica(409, 'PEDIDO_COM_OCORRENCIA_ABERTA', 'Pedido com ocorrência aberta', 'Resolva a ocorrência aberta antes de iniciar a separação.');
  const agoraIso = new Date(agoraMs).toISOString();
  pedido.status = 'EM_SEPARACAO';
  pedido.historico.push({ id: proximoUuidLogistica(estado), statusAnterior: 'PAGO', statusNovo: 'EM_SEPARACAO', autorPapel: 'OPERADOR_LOGISTICO', observacao: `Separação iniciada por ${auth.usuario.nome}`, criadoEm: agoraIso });
  registrarNotificacao(estado, [reg.usuarioId], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: pedido.id, numeroPedido: pedido.numero, statusNovo: 'EM_SEPARACAO', titulo: `Pedido #${pedido.numero} em separação`, texto: 'Seu Pedido entrou em separação pela equipe de logística.', criadoEm: agoraIso }, agoraMs);
  return { status: 200, corpo: montarDetalheOperacao(estado, pedido, agoraMs) };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema }) {
  const saida = manipularLogistica({ metodo, caminho, query: url?.searchParams, headers: req.headers, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId);
  return true;
}
