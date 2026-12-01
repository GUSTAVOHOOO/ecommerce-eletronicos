// Stub stateful de ações logísticas: ocorrência, expedição e entrega (Marco 3: UC-LOG-02..04, RN-LOG-01..05, RN-CAN-04, RN-NOT-03, D-18, D-62).
import { autenticarOperador, buscarPedidoOperacao, erroLogistica, garantirEstadoLogistica, montarDetalheOperacao, proximoUuidLogistica, temOcorrenciaAberta } from './stub-m3-logistica.mjs';
import { registrarNotificacao } from './stub-m3-notificacoes.mjs';

const TIPOS_OCORRENCIA = new Set(['ESTOQUE_DIVERGENTE', 'AVARIA', 'ENDERECO_INVALIDO']);
const TRANSPORTADORAS = new Set(['CORREIOS', 'JADLOG', 'LOGGI', 'ENTREGA_PROPRIA']);
const STATUS_OCORRENCIA = new Set(['PAGO', 'EM_SEPARACAO']);
const CAMPOS_OCORRENCIA = new Set(['tipo', 'descricao']);
const CAMPOS_EXPEDICAO = new Set(['transportadora', 'codigoRastreio']);
const ROTA_ACAO_RE = /^\/operacao\/pedidos\/([^/]+)\/(ocorrencias|expedicao|entrega)$/;

const normalizarRota = (c) => {
  const i = c.indexOf('?'), p = i === -1 ? c : c.slice(0, i);
  return p === '/v1' ? '/' : p.startsWith('/v1/') ? p.slice(3) : p;
};

function validarObjeto(corpo, permitidos) {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return [{ campo: '<raiz>', mensagem: 'Corpo JSON deve ser um objeto.' }];
  const extras = Object.keys(corpo).filter((k) => !permitidos.has(k));
  return extras.length ? [{ campo: extras[0], mensagem: `Campo não permitido: ${extras[0]}.` }] : [];
}

function validarOcorrencia(corpo) {
  const erros = validarObjeto(corpo, CAMPOS_OCORRENCIA);
  if (erros.length) return { falha: erroLogistica(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos inválidos para registrar ocorrência.', erros) };
  if (typeof corpo.tipo !== 'string' || !TIPOS_OCORRENCIA.has(corpo.tipo)) erros.push({ campo: 'tipo', mensagem: 'Informe ESTOQUE_DIVERGENTE, AVARIA ou ENDERECO_INVALIDO.' });
  const descricao = typeof corpo.descricao === 'string' ? corpo.descricao.trim() : '';
  if (typeof corpo.descricao !== 'string' || descricao.length < 5 || corpo.descricao.length > 1000) erros.push({ campo: 'descricao', mensagem: 'Descrição deve ter entre 5 e 1.000 caracteres.' });
  return erros.length ? { falha: erroLogistica(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique o tipo e a descrição da ocorrência.', erros) } : { tipo: corpo.tipo, descricao };
}

function validarExpedicao(corpo) {
  const erros = validarObjeto(corpo, CAMPOS_EXPEDICAO);
  if (erros.length) return { falha: erroLogistica(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Campos inválidos para expedir pedido.', erros) };
  if (typeof corpo.transportadora !== 'string' || !TRANSPORTADORAS.has(corpo.transportadora)) erros.push({ campo: 'transportadora', mensagem: 'Informe CORREIOS, JADLOG, LOGGI ou ENTREGA_PROPRIA.' });
  const codigoRastreio = typeof corpo.codigoRastreio === 'string' ? corpo.codigoRastreio.trim() : '';
  if (typeof corpo.codigoRastreio !== 'string' || codigoRastreio.length < 3 || corpo.codigoRastreio.length > 50) erros.push({ campo: 'codigoRastreio', mensagem: 'Código de rastreio deve ter entre 3 e 50 caracteres.' });
  return erros.length ? { falha: erroLogistica(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique a transportadora e o código de rastreio.', erros) } : { transportadora: corpo.transportadora, codigoRastreio };
}

/** @param {{ metodo: string, caminho: string, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularLogisticaAcoes({ metodo, caminho, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  if (metodo !== 'POST') return null;
  const match = normalizarRota(caminho).match(ROTA_ACAO_RE);
  if (!match) return null;
  garantirEstadoLogistica(estado);
  const auth = autenticarOperador(headers, estado, agoraMs);
  if (auth.falha) return auth.falha;

  const pedidoId = decodeURIComponent(match[1]), acao = match[2], agoraIso = new Date(agoraMs).toISOString();

  if (acao === 'ocorrencias') {
    const ent = validarOcorrencia(corpo);
    if (ent.falha) return ent.falha;
    const busca = buscarPedidoOperacao(estado, pedidoId);
    if (busca.falha) return busca.falha;
    const { pedido } = busca.reg;
    if (!STATUS_OCORRENCIA.has(pedido.status)) return erroLogistica(409, 'TRANSICAO_INVALIDA', 'Transição inválida', 'Somente pedidos em Pago ou Em Separação podem registrar ocorrência.');
    if (temOcorrenciaAberta(estado, pedido.id)) return erroLogistica(409, 'OCORRENCIA_JA_ABERTA', 'Ocorrência já aberta', 'O pedido já possui uma ocorrência aberta.');
    const ocorrencia = {
      id: proximoUuidLogistica(estado), pedidoId: pedido.id, numeroPedido: pedido.numero,
      tipo: ent.tipo, descricao: ent.descricao, status: 'ABERTA',
      abertaPorId: auth.usuario.id, abertaPorNome: auth.usuario.nome,
      resolucao: null, observacaoResolucao: null, resolvidaPorId: null, resolvidaPorNome: null, resolvidaEm: null, criadoEm: agoraIso,
    };
    estado.ocorrencias.push(ocorrencia);
    const admins = estado.usuarios.filter((u) => u.papel === 'ADMINISTRADOR' && u.ativo).map((u) => u.id);
    registrarNotificacao(estado, admins, { tipo: 'OCORRENCIA_ABERTA', pedidoId: pedido.id, numeroPedido: pedido.numero, ocorrenciaId: ocorrencia.id, statusNovo: null, titulo: `Ocorrência aberta no Pedido #${pedido.numero}`, texto: `${ent.tipo}: ${ent.descricao}`, criadoEm: agoraIso }, agoraMs);
    return { status: 201, corpo: { ...ocorrencia } };
  }

  if (acao === 'expedicao') {
    const ent = validarExpedicao(corpo);
    if (ent.falha) return ent.falha;
    const busca = buscarPedidoOperacao(estado, pedidoId);
    if (busca.falha) return busca.falha;
    const { reg } = busca, pedido = reg.pedido;
    if (pedido.status !== 'EM_SEPARACAO') return erroLogistica(409, 'TRANSICAO_INVALIDA', 'Transição inválida', 'Somente pedidos Em Separação podem ser expedidos.');
    if (temOcorrenciaAberta(estado, pedido.id)) return erroLogistica(409, 'PEDIDO_COM_OCORRENCIA_ABERTA', 'Pedido com ocorrência aberta', 'Resolva a ocorrência aberta antes de expedir o pedido.');
    pedido.status = 'ENVIADO';
    pedido.transportadora = ent.transportadora;
    pedido.codigoRastreio = ent.codigoRastreio;
    pedido.enviadoEm = agoraIso;
    pedido.historico.push({ id: proximoUuidLogistica(estado), statusAnterior: 'EM_SEPARACAO', statusNovo: 'ENVIADO', autorPapel: 'OPERADOR_LOGISTICO', observacao: `Expedido via ${ent.transportadora} (${ent.codigoRastreio}) por ${auth.usuario.nome}`, criadoEm: agoraIso });
    registrarNotificacao(estado, [reg.usuarioId], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: pedido.id, numeroPedido: pedido.numero, statusNovo: 'ENVIADO', titulo: `Pedido #${pedido.numero} enviado`, texto: `Seu Pedido foi enviado via ${ent.transportadora}. Código de rastreio: ${ent.codigoRastreio}.`, criadoEm: agoraIso }, agoraMs);
    return { status: 200, corpo: montarDetalheOperacao(estado, pedido, agoraMs) };
  }

  const busca = buscarPedidoOperacao(estado, pedidoId);
  if (busca.falha) return busca.falha;
  const { reg } = busca, pedido = reg.pedido;
  if (pedido.status === 'ENTREGUE') return { status: 200, corpo: montarDetalheOperacao(estado, pedido, agoraMs) };
  if (pedido.status !== 'ENVIADO') return erroLogistica(409, 'TRANSICAO_INVALIDA', 'Transição inválida', 'Somente pedidos Enviados podem ter a entrega confirmada.');
  pedido.status = 'ENTREGUE';
  pedido.entregueEm = agoraIso;
  pedido.historico.push({ id: proximoUuidLogistica(estado), statusAnterior: 'ENVIADO', statusNovo: 'ENTREGUE', autorPapel: 'OPERADOR_LOGISTICO', observacao: `Entrega confirmada por ${auth.usuario.nome}`, criadoEm: agoraIso });
  registrarNotificacao(estado, [reg.usuarioId], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: pedido.id, numeroPedido: pedido.numero, statusNovo: 'ENTREGUE', titulo: `Pedido #${pedido.numero} entregue`, texto: 'A entrega do seu Pedido foi confirmada. Você já pode avaliar os Produtos.', criadoEm: agoraIso }, agoraMs);
  return { status: 200, corpo: montarDetalheOperacao(estado, pedido, agoraMs) };
}

export async function tratarRota({ req, res, estado, metodo, caminho, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  if (metodo !== 'POST') return false;
  const match = normalizarRota(caminho).match(ROTA_ACAO_RE);
  if (!match) return false;
  let corpo = null;
  if (match[2] !== 'entrega') {
    try { corpo = await lerCorpoJson(req); } catch (e) {
      enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e instanceof Error ? e.message : 'JSON inválido.', instance, correlationId });
      return true;
    }
  }
  const saida = manipularLogisticaAcoes({ metodo, caminho, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId });
  else enviarJson(res, saida.status, saida.corpo, correlationId);
  return true;
}
