// Stub stateful Admin Contas Internas (UC-ADM-07, RN-CON-05..09, D-50, TC-ADM-09, TC-ADM-10).
import { autenticarAdmin, erroAdmin, paginarAdmin, proximoUuidAdmin, registrarAuditoria } from './stub-m4-categorias-painel.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RE_ID = /^\/admin\/contas-internas\/([^/]+)$/, RE_REDEF = /^\/admin\/contas-internas\/([^/]+)\/redefinicao-senha$/;
const PAPEIS_INTERNOS = new Set(['ADMINISTRADOR', 'OPERADOR_LOGISTICO']);
const CHAVES_CRIAR = new Set(['nome', 'email', 'papel']), CHAVES_ATUALIZAR = new Set(['papel', 'ativo']);
const ehObj = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const normalizarRotaEQuery = (caminho, query) => {
  const i = caminho.indexOf('?'), b = i === -1 ? caminho : caminho.slice(0, i), rota = b === '/v1' ? '/' : b.startsWith('/v1/') ? b.slice(3) : b;
  return { rota, params: query instanceof URLSearchParams ? query : ehObj(query) ? new URLSearchParams(Object.entries(query).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) : new URLSearchParams(i === -1 ? '' : caminho.slice(i + 1)) };
};
const gerarSenhaTemporaria = (estado) => `Tmp#${String(estado.sequencia++).padStart(6, '0')}!Loja26`;
const serConta = (u) => ({ id: u.id, nome: u.nome, email: u.email, papel: u.papel, ativo: Boolean(u.ativo), trocaSenhaObrigatoria: Boolean(u.trocaSenhaObrigatoria), ultimoAcessoEm: u.ultimoAcessoEm ?? null, desativadoEm: u.desativadoEm ?? null, criadoEm: u.criadoEm });
const revogarSessoes = (estado, usuarioId) => {
  if (estado.sessoes instanceof Map) for (const s of estado.sessoes.values()) if (s.usuarioId === usuarioId) s.revogada = true;
};

function validarCriar(corpo) {
  if (!ehObj(corpo)) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Corpo JSON deve ser um objeto.') };
  const extras = Object.keys(corpo).filter((k) => !CHAVES_CRIAR.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
  if (extras.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos na conta interna.', extras) };
  const erros = [];
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
  const email = typeof corpo.email === 'string' ? corpo.email.trim().toLowerCase() : '';
  if (typeof corpo.nome !== 'string' || nome.length < 2 || nome.length > 120) erros.push({ campo: 'nome', mensagem: 'Nome deve ter entre 2 e 120 caracteres.' });
  if (typeof corpo.email !== 'string' || email.length > 254 || !EMAIL_RE.test(email)) erros.push({ campo: 'email', mensagem: 'Informe um e-mail válido com até 254 caracteres.' });
  if (typeof corpo.papel !== 'string' || !PAPEIS_INTERNOS.has(corpo.papel)) erros.push({ campo: 'papel', mensagem: 'papel deve ser ADMINISTRADOR ou OPERADOR_LOGISTICO.' });
  return erros.length ? { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos da conta interna.', erros) } : { nome, email, papel: corpo.papel };
}

function validarAtualizar(corpo) {
  if (!ehObj(corpo) || Object.keys(corpo).length === 0) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe ao menos papel ou ativo para atualizar a conta interna.') };
  const extras = Object.keys(corpo).filter((k) => !CHAVES_ATUALIZAR.has(k)).map((k) => ({ campo: k, mensagem: `Campo não permitido: ${k}.` }));
  if (extras.length) return { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos não permitidos na atualização da conta interna.', extras) };
  const erros = [];
  if (corpo.papel !== undefined && (typeof corpo.papel !== 'string' || !PAPEIS_INTERNOS.has(corpo.papel))) erros.push({ campo: 'papel', mensagem: 'papel deve ser ADMINISTRADOR ou OPERADOR_LOGISTICO.' });
  if (corpo.ativo !== undefined && typeof corpo.ativo !== 'boolean') erros.push({ campo: 'ativo', mensagem: 'ativo deve ser booleano.' });
  return erros.length ? { falha: erroAdmin(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique os campos informados.', erros) } : { papel: corpo.papel, ativo: corpo.ativo };
}

/** @param {{ metodo: string, caminho: string, query?: URLSearchParams | Record<string, unknown>, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularAdminContasInternas({ metodo, caminho, query, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const { rota, params } = normalizarRotaEQuery(caminho, query);
  const ehListar = metodo === 'GET' && rota === '/admin/contas-internas', ehCriar = metodo === 'POST' && rota === '/admin/contas-internas';
  const mId = metodo === 'PATCH' ? rota.match(RE_ID) : null, mRedef = metodo === 'POST' ? rota.match(RE_REDEF) : null;
  if (!ehListar && !ehCriar && !mId && !mRedef) return null;
  const auth = autenticarAdmin(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;
  const agoraIso = new Date(agoraMs).toISOString();

  if (ehListar) {
    const papelRaw = params.get('papel'), ativoRaw = params.get('ativo'), erros = [];
    if (papelRaw !== null && !PAPEIS_INTERNOS.has(papelRaw)) erros.push({ campo: 'papel', mensagem: 'papel deve ser ADMINISTRADOR ou OPERADOR_LOGISTICO.' });
    if (ativoRaw !== null && ativoRaw !== 'true' && ativoRaw !== 'false') erros.push({ campo: 'ativo', mensagem: 'ativo deve ser true ou false.' });
    if (erros.length) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'Filtros inválidos', 'Verifique os filtros de contas internas.', erros);
    const filtradas = estado.usuarios
      .filter((u) => PAPEIS_INTERNOS.has(u.papel) && (papelRaw === null || u.papel === papelRaw) && (ativoRaw === null || Boolean(u.ativo) === (ativoRaw === 'true')))
      .slice()
      .sort((a, b) => Date.parse(b.criadoEm) - Date.parse(a.criadoEm) || b.id.localeCompare(a.id));
    const pag = paginarAdmin(filtradas, params);
    return pag.falha ? pag.falha : { status: 200, corpo: { itens: pag.itens.map(serConta), page: pag.page, size: pag.size, total: pag.total } };
  }

  if (ehCriar) {
    const val = validarCriar(corpo);
    if (val.falha) return val.falha;
    if (estado.usuarios.some((u) => u.email.trim().toLowerCase() === val.email)) {
      return erroAdmin(409, 'EMAIL_JA_CADASTRADO', 'E-mail já cadastrado', 'Este e-mail já está em uso por outro Usuário.', [{ campo: 'email', mensagem: 'Este e-mail já está em uso por outro Usuário.' }]);
    }
    const id = proximoUuidAdmin(estado), senhaTemporaria = gerarSenhaTemporaria(estado);
    const novo = { id, papel: val.papel, nome: val.nome, email: val.email, senha: senhaTemporaria, cpf: null, telefone: null, emailVerificado: true, emailVerificadoEm: agoraIso, consentimentoMarketing: false, trocaSenhaObrigatoria: true, ativo: true, ultimoAcessoEm: null, desativadoEm: null, criadoEm: agoraIso };
    estado.usuarios.push(novo);
    const conta = serConta(novo);
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'USUARIO', entidadeId: id, acao: 'CRIAR', antes: null, depois: conta }, agoraMs);
    return { status: 201, corpo: { conta, senhaTemporaria } };
  }

  const usuarioId = decodeURIComponent((mId ?? mRedef)[1]);
  if (!UUID_RE.test(usuarioId)) return erroAdmin(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'usuarioId deve ser um UUID válido.');
  const usuario = /** @type {Record<string, unknown> | undefined} */ (estado.usuarios.find((u) => u.id === usuarioId && PAPEIS_INTERNOS.has(u.papel)));
  if (!usuario) return erroAdmin(404, 'RECURSO_NAO_ENCONTRADO', 'Conta interna não encontrada', 'Conta interna inexistente.');

  if (mRedef) {
    const antes = serConta(usuario), senhaTemporaria = gerarSenhaTemporaria(estado);
    usuario.senha = senhaTemporaria;
    usuario.trocaSenhaObrigatoria = true;
    revogarSessoes(estado, String(usuario.id));
    registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'USUARIO', entidadeId: String(usuario.id), acao: 'REDEFINIR_SENHA', antes, depois: serConta(usuario) }, agoraMs);
    return { status: 200, corpo: { usuarioId: String(usuario.id), senhaTemporaria } };
  }

  const val = validarAtualizar(corpo);
  if (val.falha) return val.falha;
  const ehPropria = usuario.id === auth.usuario.id;
  const novoPapel = val.papel ?? usuario.papel, novoAtivo = val.ativo ?? Boolean(usuario.ativo);
  const totalAdminsAtivos = estado.usuarios.filter((u) => u.papel === 'ADMINISTRADOR' && u.ativo).length;
  const vaiPerderAdminAtivo = usuario.papel === 'ADMINISTRADOR' && Boolean(usuario.ativo) && (!novoAtivo || novoPapel !== 'ADMINISTRADOR');
  if (ehPropria && !novoAtivo) return erroAdmin(409, 'AUTO_DESATIVACAO_PROIBIDA', 'Auto-desativação proibida', 'Você não pode desativar a própria conta.');
  if (vaiPerderAdminAtivo && totalAdminsAtivos <= 1) return erroAdmin(409, 'ULTIMO_ADMINISTRADOR_ATIVO', 'Último Administrador ativo', 'Não é possível desativar ou alterar o papel do último Administrador ativo (RN-CON-07).');
  if (ehPropria && novoPapel !== 'ADMINISTRADOR') return erroAdmin(409, 'AUTO_DESATIVACAO_PROIBIDA', 'Auto-rebaixamento proibido', 'Você não pode rebaixar o papel da própria conta.');

  const antes = serConta(usuario);
  const mudouPapel = novoPapel !== usuario.papel, foiDesativada = Boolean(usuario.ativo) && !novoAtivo, foiReativada = !usuario.ativo && novoAtivo;
  let senhaTemporaria = null;
  if (mudouPapel) usuario.papel = novoPapel;
  if (foiDesativada) { usuario.ativo = false; usuario.desativadoEm = agoraIso; }
  if (foiReativada) {
    senhaTemporaria = gerarSenhaTemporaria(estado);
    Object.assign(usuario, { ativo: true, desativadoEm: null, senha: senhaTemporaria, trocaSenhaObrigatoria: true });
  }
  if (mudouPapel || foiDesativada || foiReativada) revogarSessoes(estado, String(usuario.id));
  const conta = serConta(usuario);
  registrarAuditoria(estado, { autorId: auth.usuario.id, entidade: 'USUARIO', entidadeId: String(usuario.id), acao: foiDesativada ? 'DESATIVAR' : foiReativada ? 'REATIVAR' : 'ATUALIZAR', antes, depois: conta }, agoraMs);
  return { status: 200, corpo: { conta, senhaTemporaria } };
}

export async function tratarRota({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  const { rota } = normalizarRotaEQuery(caminho);
  const lerBody = (metodo === 'POST' && rota === '/admin/contas-internas') || (metodo === 'PATCH' && RE_ID.test(rota));
  if (!lerBody && !((metodo === 'GET' && rota === '/admin/contas-internas') || (metodo === 'POST' && RE_REDEF.test(rota)))) return false;
  let corpo = null;
  if (lerBody) { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId }); return true; } }
  const saida = manipularAdminContasInternas({ metodo, caminho, query: url?.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
