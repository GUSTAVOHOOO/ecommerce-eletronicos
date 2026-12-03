// Stub stateful Admin: Imagens multipart e Movimentações de Estoque (UC-ADM-02, UC-ADM-03, RN-CAT-05..06, RN-EST-01..06, RN-NOT-03, RNF-SEG-20).
import { registrarNotificacao } from './stub-m3-notificacoes.mjs';
import { autenticarAdmin, erroAdmin, paginarAdmin, proximoUuidAdmin, registrarAuditoria } from './stub-m4-categorias-painel.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const R_IMG = /^\/admin\/produtos\/([^/]+)\/imagens$/, R_DEL = /^\/admin\/produtos\/([^/]+)\/imagens\/([^/]+)$/, R_EST = /^\/admin\/produtos\/([^/]+)\/movimentacoes-estoque$/;
const MAX_BYTES = 5_242_880, MAX_MULTIPART = MAX_BYTES + 262_144, MAX_IMAGENS = 8, ESTOQUE_MIN_PADRAO = 5;
const CHAVES_REORD = new Set(['imagens']), CHAVES_ITEM = new Set(['imagemId', 'ordem', 'principal']), CHAVES_MOV = new Set(['tipo', 'quantidade', 'motivo']), TIPOS_MANUAIS = new Set(['ENTRADA', 'AJUSTE']);
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semV1 = (c) => { const i = c.indexOf('?'), p = i === -1 ? c : c.slice(0, i); return p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p; };
const queryDe = (c, q) => (q !== undefined ? q : new URLSearchParams(c.includes('?') ? c.slice(c.indexOf('?') + 1) : ''));
const validarObj = (o, set) => (!o || typeof o !== 'object' || Array.isArray(o) ? [{ campo: '<raiz>', mensagem: 'Corpo JSON deve ser um objeto.' }] : Object.keys(o).filter((k) => !set.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` })));
const detectarFormato = (b) => (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg'
  : b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a ? 'image/png'
    : b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' ? 'image/webp' : null);

function parseMultipart(buf, boundary) {
  const delim = Buffer.from(`--${boundary}`, 'latin1'), partes = [];
  for (let pos = buf.indexOf(delim); pos !== -1; ) {
    pos += delim.length;
    if (buf[pos] === 0x2d && buf[pos + 1] === 0x2d) break;
    pos += buf[pos] === 0x0d && buf[pos + 1] === 0x0a ? 2 : buf[pos] === 0x0a ? 1 : 0;
    const crlf = buf.indexOf('\r\n\r\n', pos, 'latin1'), lf = buf.indexOf('\n\n', pos, 'latin1');
    const sep = crlf !== -1 && (lf === -1 || crlf < lf) ? crlf : lf, sepLen = sep === crlf ? 4 : 2;
    if (sep === -1) break;
    const cab = buf.subarray(pos, sep).toString('utf8'), inicio = sep + sepLen, prox = buf.indexOf(delim, inicio);
    if (prox === -1) break;
    const fim = prox >= inicio + 2 && buf[prox - 2] === 0x0d && buf[prox - 1] === 0x0a ? prox - 2 : prox >= inicio + 1 && buf[prox - 1] === 0x0a ? prox - 1 : prox;
    const nome = cab.match(/name="([^"]+)"/i)?.[1], ct = cab.match(/^content-type:\s*([^;\r\n]+)/im)?.[1]?.trim().toLowerCase() ?? '';
    if (nome) partes.push({ nome, ct, dados: buf.subarray(inicio, fim) });
    pos = prox;
  }
  return partes;
}

const lerCorpoBruto = (req) => new Promise((resolve, reject) => {
  const chunks = []; let total = 0, excedeu = false;
  req.on('data', (c) => {
    total += c.length;
    if (total > MAX_MULTIPART) { excedeu = true; req.destroy?.(); resolve({ excedeu: true, buffer: null }); return; }
    chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  });
  req.on('end', () => { if (!excedeu) resolve({ excedeu: false, buffer: Buffer.concat(chunks) }); });
  req.on('error', (e) => { if (!excedeu) reject(e); });
});

function enviarImagem(produto, headers, corpo, estado, autorId, agoraMs) {
  const ct = String(header(headers, 'content-type') ?? ''), mB = /multipart\/form-data/i.test(ct) ? ct.match(/boundary=(?:"([^"]+)"|([^\s;]+))/i) : null;
  const boundary = mB?.[1] ?? mB?.[2] ?? null;
  const buf = Buffer.isBuffer(corpo) ? corpo : corpo instanceof Uint8Array ? Buffer.from(corpo.buffer, corpo.byteOffset, corpo.byteLength) : typeof corpo === 'string' ? Buffer.from(corpo, 'latin1') : null;
  if (!boundary || !buf) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Upload inválido', 'Envie um corpo multipart/form-data válido.');
  const partes = parseMultipart(buf, boundary), extra = partes.find((p) => p.nome !== 'arquivo' && p.nome !== 'principal');
  if (extra) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Campo não permitido', `Campo não permitido: ${extra.nome}.`, [{ campo: extra.nome, mensagem: `Campo não permitido: ${extra.nome}.` }]);
  const arq = partes.find((p) => p.nome === 'arquivo');
  if (!arq) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Arquivo ausente', 'Informe o campo arquivo no upload.', [{ campo: 'arquivo', mensagem: 'Arquivo obrigatório.' }]);
  if (arq.dados.length > MAX_BYTES) return erroAdmin(413, 'ARQUIVO_MUITO_GRANDE', 'Arquivo muito grande', 'O arquivo excede o tamanho máximo de 5 MB.');
  const fmt = detectarFormato(arq.dados);
  if (!fmt || (arq.ct && arq.ct !== 'application/octet-stream' && arq.ct !== fmt)) return erroAdmin(400, 'ARQUIVO_IMAGEM_INVALIDO', 'Imagem inválida', 'Envie uma imagem JPEG, PNG ou WebP válida.');
  const pPart = partes.find((p) => p.nome === 'principal'); let principal = false;
  if (pPart) { const v = pPart.dados.toString('utf8').trim().toLowerCase(); if (v !== 'true' && v !== 'false') return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Campo inválido', 'principal deve ser booleano.'); principal = v === 'true'; }
  const imagens = (produto.imagens ??= []);
  if (imagens.length >= MAX_IMAGENS) return erroAdmin(409, 'LIMITE_IMAGENS_ATINGIDO', 'Limite de imagens atingido', 'O produto já possui o limite máximo de 8 imagens.');
  if (imagens.length === 0) principal = true; else if (principal) imagens.forEach((img) => { img.principal = false; });
  const id = proximoUuidAdmin(estado), arquivo = `${id}.webp`, nova = { id, url: `/imagens/${arquivo}`, arquivo, ordem: imagens.length + 1, principal, larguraPx: 800, alturaPx: 800 };
  imagens.push(nova); estado.imagensDisponiveis?.add(arquivo);
  registrarAuditoria(estado, { autorId, entidade: 'PRODUTO_IMAGEM', entidadeId: id, acao: 'CRIAR', antes: null, depois: { ...nova } }, agoraMs);
  return { status: 201, corpo: { ...nova } };
}
function reordenarImagens(produto, corpo, estado, autorId, agoraMs) {
  const erros = validarObj(corpo, CHAVES_REORD);
  if (erros.length || !Array.isArray(corpo.imagens) || corpo.imagens.length < 1 || corpo.imagens.length > MAX_IMAGENS) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe de 1 a 8 imagens para reordenar.', erros);
  const itens = corpo.imagens, ids = new Set(), ordens = new Set(); let principais = 0;
  for (const it of itens) {
    if (validarObj(it, CHAVES_ITEM).length || typeof it.imagemId !== 'string' || !UUID_RE.test(it.imagemId) || !Number.isInteger(it.ordem) || it.ordem < 1 || it.ordem > MAX_IMAGENS || typeof it.principal !== 'boolean') return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Cada item deve conter imagemId, ordem (1..8) e principal.');
    ids.add(it.imagemId); ordens.add(it.ordem); if (it.principal) principais += 1;
  }
  if (principais !== 1 || ids.size !== itens.length || ordens.size !== itens.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Ordenação inválida', 'Informe exatamente uma imagem principal sem repetir imagemId ou ordem.');
  const mapa = new Map((produto.imagens ?? []).map((img) => [img.id, img]));
  if (itens.some((it) => !mapa.has(it.imagemId))) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Imagem não encontrada', 'Uma ou mais imagens não pertencem a este produto.');
  if (itens.length !== mapa.size) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Lista incompleta', 'Informe todas as imagens do produto na reordenação.');
  const antes = produto.imagens.map((i) => ({ ...i }));
  for (const it of itens) { const alvo = mapa.get(it.imagemId); alvo.ordem = it.ordem; alvo.principal = it.principal; }
  produto.imagens.sort((a, b) => a.ordem - b.ordem);
  const depois = produto.imagens.map((i) => ({ ...i }));
  registrarAuditoria(estado, { autorId, entidade: 'PRODUTO_IMAGEM', entidadeId: produto.id, acao: 'REORDENAR', antes, depois }, agoraMs);
  return { status: 200, corpo: { itens: depois } };
}
function removerImagem(produto, imagemId, estado, autorId, agoraMs) {
  if (!UUID_RE.test(imagemId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'imagemId deve ser um UUID válido.');
  const imagens = (produto.imagens ??= []), idx = imagens.findIndex((img) => img.id === imagemId);
  if (idx === -1) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Imagem não encontrada', 'Imagem inexistente neste produto.');
  if (produto.ativo && imagens.length <= 1) return erroAdmin(409, 'ULTIMA_IMAGEM_PRODUTO_ATIVO', 'Última imagem de produto ativo', 'Desative o produto antes de remover a última imagem.');
  const [removida] = imagens.splice(idx, 1); estado.imagensDisponiveis?.delete(removida.arquivo);
  imagens.forEach((img, i) => { img.ordem = i + 1; });
  if (removida.principal && imagens.length > 0) imagens[0].principal = true;
  registrarAuditoria(estado, { autorId, entidade: 'PRODUTO_IMAGEM', entidadeId: removida.id, acao: 'EXCLUIR', antes: { ...removida }, depois: null }, agoraMs);
  return { status: 204, corpo: null };
}
function registrarMovimentacao(produto, corpo, estado, autor, agoraMs) {
  const erros = validarObj(corpo, CHAVES_MOV);
  if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos inválidos na movimentação de estoque.', erros);
  const { tipo, quantidade } = corpo, motivo = typeof corpo.motivo === 'string' ? corpo.motivo.trim() : '';
  if (typeof tipo !== 'string' || !TIPOS_MANUAIS.has(tipo)) erros.push({ campo: 'tipo', mensagem: 'Tipo deve ser ENTRADA ou AJUSTE.' });
  if (!Number.isSafeInteger(quantidade) || quantidade === 0 || (tipo === 'ENTRADA' && quantidade < 0)) erros.push({ campo: 'quantidade', mensagem: tipo === 'ENTRADA' ? 'Quantidade de entrada deve ser inteira positiva.' : 'Quantidade deve ser inteira diferente de zero.' });
  if (typeof corpo.motivo !== 'string' || motivo.length < 3 || motivo.length > 500) erros.push({ campo: 'motivo', mensagem: 'Motivo obrigatório entre 3 e 500 caracteres.' });
  if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos da movimentação.', erros);
  const anterior = produto.estoqueDisponivel ?? 0, minimo = produto.estoqueMinimo ?? ESTOQUE_MIN_PADRAO, resultante = anterior + quantidade;
  if (resultante < 0) return erroAdmin(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente', `O ajuste deixaria o estoque negativo. Estoque atual: ${anterior}.`);
  produto.estoqueDisponivel = resultante;
  const mov = Object.freeze({ id: proximoUuidAdmin(estado), produtoId: produto.id, tipo, quantidade, estoqueResultante: resultante, motivo, pedidoId: null, autorId: autor.id, autorNome: autor.nome, criadoEm: new Date(agoraMs).toISOString() });
  (/** @type {typeof estado & { movimentacoesEstoque?: Array<Record<string, unknown>> }} */ (estado).movimentacoesEstoque ??= []).push(mov);
  registrarAuditoria(estado, { autorId: autor.id, entidade: 'MOVIMENTACAO_ESTOQUE', entidadeId: mov.id, acao: tipo, antes: { estoque: anterior }, depois: { estoque: resultante, quantidade, motivo } }, agoraMs);
  if (anterior > minimo && resultante <= minimo) {
    const admins = estado.usuarios.filter((u) => u.papel === 'ADMINISTRADOR' && u.ativo).map((u) => u.id);
    if (admins.length > 0) registrarNotificacao(estado, admins, { tipo: 'ESTOQUE_MINIMO', titulo: 'Estoque mínimo atingido', texto: `${produto.nome} atingiu ${resultante} unidade(s) (mínimo: ${minimo}).`, produtoId: produto.id }, agoraMs);
  }
  return { status: 201, corpo: { ...mov } };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Buffer | Uint8Array | string | Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminImagensEstoque({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const rota = semV1(caminho), mImg = (metodo === 'POST' || metodo === 'PATCH') ? rota.match(R_IMG) : null, mDel = metodo === 'DELETE' ? rota.match(R_DEL) : null, mEst = (metodo === 'GET' || metodo === 'POST') ? rota.match(R_EST) : null;
  if (!mImg && !mDel && !mEst) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  const produtoId = decodeURIComponent((mImg ?? mDel ?? mEst)[1]);
  if (!UUID_RE.test(produtoId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'produtoId deve ser um UUID válido.');
  const produto = estado.produtos.find((p) => p.id === produtoId);
  if (!produto) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado', 'Produto inexistente.');
  if (mImg) return metodo === 'POST' ? enviarImagem(produto, headers, corpo, estado, auth.usuario.id, agoraMs) : reordenarImagens(produto, corpo, estado, auth.usuario.id, agoraMs);
  if (mDel) return removerImagem(produto, decodeURIComponent(mDel[2]), estado, auth.usuario.id, agoraMs);
  if (metodo === 'GET') {
    const lista = (/** @type {typeof estado & { movimentacoesEstoque?: Array<{ produtoId: string }> }} */ (estado).movimentacoesEstoque ?? []).filter((m) => m.produtoId === produto.id).slice().reverse();
    const pag = paginarAdmin(lista, queryDe(caminho, query));
    return pag.falha ? pag.falha : { status: 200, corpo: { produtoId: produto.id, estoqueAtual: produto.estoqueDisponivel ?? 0, estoqueMinimo: produto.estoqueMinimo ?? ESTOQUE_MIN_PADRAO, itens: pag.itens.map((m) => ({ ...m })), page: pag.page, size: pag.size, total: pag.total } };
  }
  return registrarMovimentacao(produto, corpo, estado, auth.usuario, agoraMs);
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const rota = semV1(caminho), ehUpload = metodo === 'POST' && R_IMG.test(rota), ehJson = (metodo === 'PATCH' && R_IMG.test(rota)) || (metodo === 'POST' && R_EST.test(rota));
  if (!ehUpload && !ehJson && !(metodo === 'DELETE' && R_DEL.test(rota)) && !(metodo === 'GET' && R_EST.test(rota))) return false;
  let corpo = null;
  if (ehUpload) {
    const auth = autenticarAdmin(req.headers, estado);
    if (auth.falha) { enviarProblema(res, { ...auth.falha.corpo, instance, correlationId }); return true; }
    const lido = await lerCorpoBruto(req);
    if (lido.excedeu) { enviarProblema(res, { status: 413, codigo: 'ARQUIVO_MUITO_GRANDE', title: 'Arquivo muito grande', detail: 'O arquivo excede o tamanho máximo de 5 MB.', instance, correlationId }); return true; }
    corpo = lido.buffer;
  } else if (ehJson) {
    try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; }
  }
  const saida = manipularAdminImagensEstoque({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else if (saida.status === 204) { res.writeHead(204, { 'X-Correlation-Id': correlationId }); res.end(); }
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
