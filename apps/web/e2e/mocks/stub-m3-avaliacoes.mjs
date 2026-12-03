// Stub stateful das rotas de avaliações do cliente (Marco 3: UC-COM-07, RN-AVA-01..05, D-12).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INT_POS_RE = /^[1-9][0-9]*$/, CAMPOS = new Set(['nota', 'comentario']);
const erro = (status, codigo, title, detail, erros = []) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros } });
const proximoUuid = (e) => `90000000-0000-4000-8000-${(e.sequencia++).toString(16).padStart(12, '0')}`;
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semExtras = (o, s) => Boolean(o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => s.has(k)));
const semV1 = (c) => (c === '/v1' ? '/' : c.startsWith('/v1/') ? c.slice(3) : c);
const donoAvaliacao = (e, av) => av.usuarioId ?? e.usuarios?.find((u) => u.papel === 'CLIENTE' && u.nome === av.autorNome)?.id ?? null;

function normalizarRotaEQuery(caminho, query) {
  const idx = caminho.indexOf('?'), rota = semV1(idx === -1 ? caminho : caminho.slice(0, idx));
  const params = query instanceof URLSearchParams ? query
    : query && typeof query === 'object' ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))
      : new URLSearchParams(idx === -1 ? '' : caminho.slice(idx + 1));
  return { rota, params };
}

function autenticarCliente(headers, estado, ms) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || ms >= reg.expiraEmMs) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erro(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const u = estado.usuarios.find((x) => x.id === reg.usuarioId && x.ativo);
  if (!u) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') };
  if (u.trocaSenhaObrigatoria) return { falha: erro(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') };
  return u.papel !== 'CLIENTE' ? { falha: erro(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a clientes.') } : { usuario: u };
}

/** @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {string} produtoId */
export function recalcularResumoProduto(estado, produtoId) {
  const visiveis = (estado.avaliacoes ?? []).filter((a) => a.produtoId === produtoId && !a.oculta);
  const totalAvaliacoes = visiveis.length;
  const notaMedia = totalAvaliacoes === 0 ? null : Math.round((visiveis.reduce((acc, a) => acc + a.nota, 0) / totalAvaliacoes) * 10) / 10;
  const prod = estado.produtos?.find((p) => p.id === produtoId);
  if (prod) { prod.notaMedia = notaMedia; prod.totalAvaliacoes = totalAvaliacoes; }
  return { notaMedia, totalAvaliacoes };
}

function validarEntrada(corpo) {
  if (!semExtras(corpo, CAMPOS)) return { falha: erro(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos inválidos na avaliação.') };
  const erros = [], temComentario = Object.prototype.hasOwnProperty.call(corpo, 'comentario') && corpo.comentario !== undefined;
  if (!Number.isInteger(corpo.nota) || corpo.nota < 1 || corpo.nota > 5) erros.push({ campo: 'nota', mensagem: 'Nota deve ser um inteiro de 1 a 5.' });
  if (temComentario && corpo.comentario !== null) {
    if (typeof corpo.comentario !== 'string') erros.push({ campo: 'comentario', mensagem: 'Comentário deve ser texto ou nulo.' });
    else if (corpo.comentario.length > 2000) erros.push({ campo: 'comentario', mensagem: 'Comentário deve ter no máximo 2.000 caracteres.' });
  }
  return erros.length
    ? { falha: erro(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique a nota e o comentário informados.', erros) }
    : { nota: corpo.nota, temComentario, comentario: temComentario ? corpo.comentario : null };
}

const serializarAvaliacao = (e, av) => ({ id: av.id, produtoId: av.produtoId, produtoSlug: e.produtos?.find((p) => p.id === av.produtoId)?.slug ?? 'produto-indisponivel', produtoNome: e.produtos?.find((p) => p.id === av.produtoId)?.nome ?? 'Produto indisponível', nota: av.nota, comentario: av.comentario ?? null, oculta: Boolean(av.oculta), motivoOcultacao: av.oculta ? (av.motivoOcultacao ?? 'Ocultada pela moderação.') : null, criadoEm: av.criadoEm, atualizadoEm: av.atualizadoEm });
const possuiPedidoEntregue = (e, uid, pid) => e.pedidos instanceof Map && [...e.pedidos.values()].some((r) => r?.usuarioId === uid && r.pedido?.status === 'ENTREGUE' && r.pedido.itens?.some((i) => i.produtoId === pid));

/** @param {Record<string, unknown> | null} corpo @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado */
export function aplicarCenario(corpo, estado) {
  const tipo = typeof corpo?.tipo === 'string' ? corpo.tipo.trim().toUpperCase() : '';
  if (tipo !== 'AVALIACAO_OCULTA') return null;
  estado.avaliacoes ??= [];
  const av = estado.avaliacoes.find((a) => a.id === corpo.avaliacaoId);
  if (!av) return { erro: 'Avaliação não encontrada para cenário AVALIACAO_OCULTA.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
  const motivo = corpo.motivo === undefined ? 'Ocultada pela moderação.' : typeof corpo.motivo === 'string' ? corpo.motivo.trim() : '';
  if (!motivo) return { erro: 'Informe um motivo válido para ocultar a avaliação.', status: 400, codigo: 'VALIDACAO_ENTRADA' };
  av.oculta = true; av.motivoOcultacao = motivo;
  return { configurado: true, tipo, avaliacaoId: av.id, produtoId: av.produtoId, oculta: true, motivoOcultacao: motivo, ...recalcularResumoProduto(estado, av.produtoId) };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, string | number | boolean>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAvaliacoes({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const mCriar = metodo === 'POST' ? rota.match(/^\/produtos\/([^/]+)\/avaliacoes$/) : null;
  const ehMinhas = metodo === 'GET' && rota === '/avaliacoes/minhas';
  const mEditar = metodo === 'PATCH' ? rota.match(/^\/avaliacoes\/([^/]+)$/) : null;
  if (!mCriar && !ehMinhas && !mEditar) return null;
  estado.avaliacoes ??= [];
  const auth = autenticarCliente(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;

  if (ehMinhas) {
    const pRaw = params.get('page'), sRaw = params.get('size');
    if ((pRaw !== null && !INT_POS_RE.test(pRaw)) || (sRaw !== null && !INT_POS_RE.test(sRaw))) return erro(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'page e size devem ser inteiros positivos.');
    const page = pRaw === null ? 1 : Number(pRaw), size = sRaw === null ? 20 : Number(sRaw);
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(size) || size < 1 || size > 50) return erro(400, 'VALIDACAO_ENTRADA', 'Paginação inválida', 'Informe page >= 1 e size entre 1 e 50.');
    const minhas = estado.avaliacoes.filter((a) => donoAvaliacao(estado, a) === auth.usuario.id).slice().sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.id.localeCompare(a.id));
    const inicio = (page - 1) * size;
    return { status: 200, corpo: { itens: minhas.slice(inicio, inicio + size).map((a) => serializarAvaliacao(estado, a)), page, size, total: minhas.length } };
  }

  const ent = validarEntrada(corpo);
  if (mCriar) {
    const produtoId = decodeURIComponent(mCriar[1]);
    if (!UUID_RE.test(produtoId)) return erro(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'produtoId deve ser um UUID válido.');
    if (ent.falha) return ent.falha;
    if (!estado.produtos.some((p) => p.id === produtoId)) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado', 'Produto inexistente.');
    if (!possuiPedidoEntregue(estado, auth.usuario.id, produtoId)) return erro(403, 'AVALIACAO_NAO_PERMITIDA', 'Avaliação não permitida', 'Somente clientes com pedido entregue contendo este produto podem avaliá-lo.');
    if (estado.avaliacoes.some((a) => a.produtoId === produtoId && donoAvaliacao(estado, a) === auth.usuario.id)) return erro(409, 'AVALIACAO_JA_EXISTE', 'Avaliação já existe', 'Você já avaliou este produto. Edite a avaliação existente.');
    const agoraIso = new Date(agoraMs).toISOString();
    const av = { id: proximoUuid(estado), produtoId, usuarioId: auth.usuario.id, autorNome: auth.usuario.nome, nota: ent.nota, comentario: ent.comentario, oculta: false, motivoOcultacao: null, criadoEm: agoraIso, atualizadoEm: agoraIso };
    estado.avaliacoes.push(av);
    recalcularResumoProduto(estado, produtoId);
    return { status: 201, corpo: serializarAvaliacao(estado, av) };
  }

  const avaliacaoId = decodeURIComponent(mEditar[1]);
  if (!UUID_RE.test(avaliacaoId)) return erro(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'avaliacaoId deve ser um UUID válido.');
  if (ent.falha) return ent.falha;
  const av = estado.avaliacoes.find((a) => a.id === avaliacaoId);
  if (!av || donoAvaliacao(estado, av) !== auth.usuario.id) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Avaliação não encontrada', 'Avaliação inexistente.');
  av.nota = ent.nota;
  if (ent.temComentario) av.comentario = ent.comentario;
  av.atualizadoEm = new Date(agoraMs).toISOString();
  recalcularResumoProduto(estado, av.produtoId);
  return { status: 200, corpo: serializarAvaliacao(estado, av) };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const rota = semV1(caminho);
  const ehCorpo = (metodo === 'POST' && /^\/produtos\/[^/]+\/avaliacoes$/.test(rota)) || (metodo === 'PATCH' && /^\/avaliacoes\/[^/]+$/.test(rota));
  if (!ehCorpo && !(metodo === 'GET' && rota === '/avaliacoes/minhas')) return false;
  let corpo = null;
  if (ehCorpo) {
    try { corpo = await lerCorpoJson(req); } catch (e) {
      enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId });
      return true;
    }
  }
  const saida = manipularAvaliacoes({ metodo, caminho, query: url?.searchParams ?? new URLSearchParams(), headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId);
  return true;
}
