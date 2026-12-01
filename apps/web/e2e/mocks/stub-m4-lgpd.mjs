// Stub stateful LGPD: exportacao e exclusao/anonimizacao de conta (UC-CON-08, UC-CON-09, RN-LEG-04..08, D-14, D-66, RNF-SEG-18).
import { erroAdmin, proximoUuidAdmin } from './stub-m4-categorias-painel.mjs';

const RE_LGPD = /^\/conta\/(exportacao|exclusao)$/, JANELA_24H_MS = 86_400_000;
const STATUS_FINAIS = new Set(['ENTREGUE', 'CANCELADO']), CHAVES_EXP = new Set(['senhaAtual']), CHAVES_EXC = new Set(['senhaAtual', 'confirmacao']), CHAVES_PROB = new Set(['status', 'codigo', 'title', 'detail', 'erros']);
const ehObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semV1 = (c) => { const i = c.indexOf('?'), p = i === -1 ? c : c.slice(0, i); return p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p; };
const garantirEstadoLgpd = (e) => { const alvo = /** @type {typeof e & { exportacoesDados?: Map<string, { id: string, criadoEm: string, criadoEmMs: number, dados: Record<string, unknown> }> }} */ (e); alvo.exportacoesDados ??= new Map(); return alvo; };
const donoAvaliacao = (e, av, nomeAtual) => (av.usuarioId !== undefined ? av.usuarioId : (nomeAtual && av.autorNome === nomeAtual ? e.usuarios.find((u) => u.papel === 'CLIENTE' && u.nome === nomeAtual)?.id ?? null : null));
const precoVigente = (p, ms) => (p.promocao && ms >= Date.parse(p.promocao.inicioEm) && ms <= Date.parse(p.promocao.fimEm) ? p.promocao.precoPromocionalCentavos : p.precoOriginalCentavos);

function autenticarCliente(headers, estado, agoraMs) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erroAdmin(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || agoraMs >= reg.expiraEmMs) return { falha: erroAdmin(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erroAdmin(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const usuario = estado.usuarios.find((u) => u.id === reg.usuarioId && u.ativo);
  if (!usuario) return { falha: erroAdmin(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') };
  if (usuario.trocaSenhaObrigatoria) return { falha: erroAdmin(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') };
  return usuario.papel !== 'CLIENTE' ? { falha: erroAdmin(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a clientes.') } : { usuario };
}

function validarEntrada(corpo, permitidos, exigirConfirmacao) {
  if (!ehObj(corpo)) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Corpo JSON deve ser um objeto.') };
  const extras = Object.keys(corpo).filter((k) => !permitidos.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
  if (extras.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos na requisição.', extras) };
  const erros = [];
  if (typeof corpo.senhaAtual !== 'string' || corpo.senhaAtual.length < 1 || corpo.senhaAtual.length > 64) erros.push({ campo: 'senhaAtual', mensagem: 'Informe a senha atual (1 a 64 caracteres).' });
  if (exigirConfirmacao && corpo.confirmacao !== true) erros.push({ campo: 'confirmacao', mensagem: 'É obrigatório confirmar explicitamente a exclusão da conta.' });
  return erros.length ? { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos informados.', erros) } : { senhaAtual: /** @type {string} */ (corpo.senhaAtual) };
}

function montarDadosExportacao(estado, u, agoraMs) {
  const conta = { id: u.id, papel: u.papel, nome: u.nome, email: u.email, cpf: u.cpf, telefone: u.telefone, emailVerificado: u.emailVerificado, emailVerificadoEm: u.emailVerificadoEm, consentimentoMarketing: Boolean(u.consentimentoMarketing), trocaSenhaObrigatoria: Boolean(u.trocaSenhaObrigatoria), criadoEm: u.criadoEm };
  const enderecos = (estado.enderecos ?? []).filter((e) => e.usuarioId === u.id).map((e) => ({ id: e.id, apelido: e.apelido, destinatario: e.destinatario, cep: e.cep, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento ?? null, bairro: e.bairro, cidade: e.cidade, uf: e.uf, padrao: Boolean(e.padrao), regiaoFreteDigito: e.regiaoFreteDigito }));
  const pedidos = (estado.pedidos instanceof Map ? [...estado.pedidos.values()] : []).filter((r) => r?.usuarioId === u.id)
    .sort((a, b) => Date.parse(b.pedido.criadoEm) - Date.parse(a.pedido.criadoEm) || b.pedido.numero - a.pedido.numero)
    .map(({ pedido: p }) => ({ id: p.id, numero: p.numero, status: p.status, formaPagamento: p.formaPagamento, totalCentavos: p.totalCentavos, totalItens: Math.max(1, (p.itens ?? []).reduce((s, it) => s + it.quantidade, 0)), prazoPagamentoEm: p.prazoPagamentoEm, criadoEm: p.criadoEm }));
  const avaliacoes = (estado.avaliacoes ?? []).filter((a) => donoAvaliacao(estado, a, u.nome) === u.id)
    .map((av) => ({ id: av.id, produtoId: av.produtoId, produtoNome: estado.produtos?.find((p) => p.id === av.produtoId)?.nome ?? 'Produto indisponível', nota: av.nota, comentario: av.comentario ?? null, oculta: Boolean(av.oculta), motivoOcultacao: av.oculta ? (av.motivoOcultacao ?? 'Ocultada pela moderação.') : null, criadoEm: av.criadoEm, atualizadoEm: av.atualizadoEm }));
  const listaDesejos = (estado.listasDesejos instanceof Map ? estado.listasDesejos.get(u.id) ?? [] : []).map((it) => {
    const prod = estado.produtos?.find((p) => p.id === it.produtoId), img = prod?.imagens?.find((i) => i.principal) ?? prod?.imagens?.[0] ?? null;
    return { id: it.id, produtoId: it.produtoId, produtoNome: prod?.nome ?? 'Produto indisponível', produtoSlug: prod?.slug ?? 'produto-indisponivel', imagemPrincipalUrl: img?.url ?? null, precoAtualCentavos: prod ? precoVigente(prod, agoraMs) : 1, produtoDesativado: !prod?.ativo, emEstoque: (prod?.estoqueDisponivel ?? 0) > 0, adicionadoEm: it.adicionadoEm };
  });
  return { conta, enderecos, pedidos, avaliacoes, listaDesejos };
}

/** @param {Record<string, unknown> | null} corpo @param {ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>} estado @param {number} [agoraMs] */
export function aplicarCenario(corpo, estado, agoraMs = Date.now()) {
  const tipo = typeof corpo?.tipo === 'string' ? corpo.tipo.trim().toUpperCase() : '';
  if (tipo !== 'EXPORTACAO_EXPIRADA' && tipo !== 'LGPD_EXPORTACAO_EXPIRADA') return null;
  const alvo = garantirEstadoLgpd(estado), horas = corpo.horasAtras === undefined ? 25 : corpo.horasAtras;
  if (typeof horas !== 'number' || !Number.isFinite(horas) || horas < 0) return { erro: 'horasAtras deve ser um número >= 0.', status: 400, codigo: 'VALIDACAO_ENTRADA' };
  const filtrou = typeof corpo.usuarioId === 'string' || typeof corpo.email === 'string';
  const uid = typeof corpo.usuarioId === 'string' ? corpo.usuarioId : typeof corpo.email === 'string' ? estado.usuarios.find((u) => u.email.toLowerCase() === corpo.email.trim().toLowerCase())?.id ?? null : null;
  const itens = filtrou ? (uid && alvo.exportacoesDados.has(uid) ? [alvo.exportacoesDados.get(uid)] : []) : [...alvo.exportacoesDados.values()];
  if (itens.length === 0) return { erro: 'Exportação de dados não encontrada.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
  const novoMs = agoraMs - Math.round(horas * 3_600_000), criadoEm = new Date(novoMs).toISOString();
  for (const reg of itens) { reg.criadoEmMs = novoMs; reg.criadoEm = criadoEm; }
  return { configurado: true, tipo, totalAtualizadas: itens.length, criadoEm };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularContaLgpd({ metodo, caminho, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const m = metodo === 'POST' ? semV1(caminho).match(RE_LGPD) : null;
  if (!m) return null;
  const auth = autenticarCliente(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  const alvo = garantirEstadoLgpd(estado), usuario = /** @type {Record<string, unknown>} */ (auth.usuario), uid = String(usuario.id);
  const erroSenha = () => erroAdmin(401, 'CREDENCIAIS_INVALIDAS', 'Senha atual incorreta', 'A senha atual informada não confere.', [{ campo: 'senhaAtual', mensagem: 'Senha atual incorreta.' }]);
  if (m[1] === 'exportacao') {
    const ent = validarEntrada(corpo, CHAVES_EXP, false);
    if (ent.falha) return ent.falha;
    if (usuario.senha !== ent.senhaAtual.normalize('NFC')) return erroSenha();
    const ant = alvo.exportacoesDados.get(uid);
    if (ant && agoraMs - ant.criadoEmMs < JANELA_24H_MS) return { status: 200, corpo: { id: ant.id, criadoEm: ant.criadoEm, reutilizada: true, dados: structuredClone(ant.dados) } };
    const id = proximoUuidAdmin(estado), criadoEm = new Date(agoraMs).toISOString(), dados = montarDadosExportacao(estado, usuario, agoraMs);
    alvo.exportacoesDados.set(uid, { id, criadoEm, criadoEmMs: agoraMs, dados });
    return { status: 200, corpo: { id, criadoEm, reutilizada: false, dados: structuredClone(dados) } };
  }
  const ent = validarEntrada(corpo, CHAVES_EXC, true);
  if (ent.falha) return ent.falha;
  const pedidosPendentes = (estado.pedidos instanceof Map ? [...estado.pedidos.values()] : [])
    .filter((r) => r?.usuarioId === uid && !STATUS_FINAIS.has(r.pedido?.status))
    .map(({ pedido: p }) => ({ id: p.id, numero: p.numero, status: p.status })).sort((a, b) => a.numero - b.numero);
  if (pedidosPendentes.length > 0) return erroAdmin(409, 'PEDIDOS_NAO_FINALIZADOS', 'Pedidos não finalizados', 'Existem Pedidos em andamento impedindo a exclusão da conta.', [], { pedidosPendentes });
  if (usuario.senha !== ent.senhaAtual.normalize('NFC')) return erroSenha();
  const nomeOriginal = String(usuario.nome ?? '');
  for (const av of estado.avaliacoes ?? []) if (donoAvaliacao(estado, av, nomeOriginal) === uid) { av.autorNome = 'Cliente'; av.usuarioId = null; }
  Object.assign(usuario, { nome: 'Cliente Anonimizado', email: `anonimizado-${uid}@anonimizado.invalid`, cpf: null, telefone: null, senha: '', ativo: false, consentimentoMarketing: false, anonimizado: true, anonimizadoEm: new Date(agoraMs).toISOString() });
  estado.enderecos = (estado.enderecos ?? []).filter((e) => e.usuarioId !== uid);
  if (estado.carrinhosCliente instanceof Map) estado.carrinhosCliente.delete(uid);
  if (estado.listasDesejos instanceof Map) estado.listasDesejos.delete(uid);
  if (Array.isArray(estado.notificacoes)) estado.notificacoes = estado.notificacoes.filter((n) => n.usuarioId !== uid);
  if (estado.consentimentos instanceof Map) estado.consentimentos.delete(uid);
  else if (Array.isArray(estado.consentimentos)) estado.consentimentos = estado.consentimentos.filter((c) => c.usuarioId !== uid);
  alvo.exportacoesDados.delete(uid);
  for (const s of estado.sessoes.values()) if (s.usuarioId === uid) s.revogada = true;
  return { status: 204, corpo: null };
}

export async function tratarRota({ req, res, estado, metodo, caminho, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  if (metodo !== 'POST' || !RE_LGPD.test(semV1(caminho))) return false;
  let corpo = null;
  try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; }
  const saida = manipularContaLgpd({ metodo, caminho, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema && Object.keys(saida.corpo).some((k) => !CHAVES_PROB.has(k))) enviarJson(res, saida.status, { type: `https://loja-eletronicos.local/erros/${saida.corpo.codigo.toLowerCase().replace(/_/g, '-')}`, instance, correlationId, ...saida.corpo }, correlationId, { 'Content-Type': 'application/problem+json' });
  else if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else if (saida.status === 204) { res.writeHead(204, { 'X-Correlation-Id': correlationId }); res.end(); }
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
