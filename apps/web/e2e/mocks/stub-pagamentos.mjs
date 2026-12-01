// Stub stateful de pagamentos, webhook de teste e SSE (Marco 2: UC-COM-02..04, UC-SIS-01, UC-SIS-04, RN-PAG-01..05, D-08, D-45).
import { createHash } from 'node:crypto';
import { CONFIGURACAO_LOJA_INICIAL } from './fixtures-marco1.mjs';
import { obterEstadoEstoque } from './stub-carrinho.mjs';
import { registrarNotificacao } from './stub-m3-notificacoes.mjs';
import { garantirEstadoPedidos } from './stub-pedidos.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORMAS = new Set(['PIX', 'CARTAO_CREDITO', 'BOLETO']), TIPOS_WEBHOOK = new Set(['PAGAMENTO_APROVADO', 'PAGAMENTO_RECUSADO', 'PAGAMENTO_EXPIRADO']);
const TTL_MS = 24 * 60 * 60 * 1000, PRAZO_PIX_MS = 30 * 60 * 1000, PRAZO_BOLETO_MS = 3 * 24 * 60 * 60 * 1000, MAX_SSE = 5;
const CARTOES_TESTE = Object.freeze({
  '4242424242424242': { bandeira: 'VISA', resultado: 'APROVADO', motivo: null }, '5555555555554444': { bandeira: 'MASTERCARD', resultado: 'APROVADO', motivo: null },
  '4000000000000002': { bandeira: 'VISA', resultado: 'RECUSADO', motivo: 'Saldo insuficiente' }, '5100000000000008': { bandeira: 'MASTERCARD', resultado: 'RECUSADO', motivo: 'Cartão bloqueado pelo emissor' },
  '4000000000009995': { bandeira: 'VISA', resultado: 'RECUSADO', motivo: 'Cartão vencido ou dados inválidos' }, '4000000000000069': { bandeira: 'VISA', resultado: 'TIMEOUT_APROVADO', motivo: null },
});
const erro = (status, codigo, title, detail, erros = []) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros } });
const proximoUuid = (e) => `90000000-0000-4000-8000-${(e.sequencia++).toString(16).padStart(12, '0')}`;
const sha256 = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semExtras = (o, s) => Boolean(o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => s.has(k)));
const formatarSse = (ev) => `id: ${ev.sequencia}\nevent: ${ev.tipo}\ndata: ${JSON.stringify(ev)}\n\n`;
export const garantirEstadoPagamentos = (e) => (garantirEstadoPedidos(e), (e.idempotenciaPagamentos ??= new Map()), (e.timeoutCartaoVisto ??= new Set()), (e.eventosSse ??= []), (e.sseSeq ??= 0), (e.sseClientes ??= new Set()), e);

function luhnValido(num) {
  if (typeof num !== 'string' || !/^[0-9]{13,19}$/.test(num)) return false;
  let soma = 0, dobrar = false;
  for (let i = num.length - 1; i >= 0; i -= 1) { let d = num.charCodeAt(i) - 48; if (dobrar && (d *= 2) > 9) d -= 9; soma += d; dobrar = !dobrar; }
  return soma % 10 === 0;
}
function autenticar(headers, estado, ms, somenteCliente) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || ms >= reg.expiraEmMs) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erro(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const u = estado.usuarios.find((x) => x.id === reg.usuarioId && x.ativo);
  return !u ? { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') }
    : u.trocaSenhaObrigatoria ? { falha: erro(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') }
      : somenteCliente && u.papel !== 'CLIENTE' ? { falha: erro(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a clientes.') } : { usuario: u };
}
export function publicarEventoSse(estado, destinatarios, dados, agoraMs) {
  const sequencia = ++estado.sseSeq, evento = { sequencia, tipo: dados.tipo, pedidoId: dados.pedidoId ?? null, numeroPedido: dados.numeroPedido ?? null, statusNovo: dados.statusNovo ?? null, produtoId: null, ocorrenciaId: null, notificacaoId: proximoUuid(estado), titulo: dados.titulo, texto: dados.texto, criadoEm: dados.criadoEm };
  estado.eventosSse = estado.eventosSse.filter((x) => agoraMs - x.criadoEmMs <= TTL_MS);
  estado.eventosSse.push({ destinatarios: new Set(destinatarios), criadoEmMs: agoraMs, evento });
  const quadro = formatarSse(evento);
  for (const cli of estado.sseClientes) { if (destinatarios.includes(cli.usuarioId) && !cli.res.writableEnded) cli.res.write(quadro); }
  return evento;
}
function aprovarPedido(estado, reg, observacao, agoraIso, agoraMs) {
  const p = reg.pedido; if (p.status !== 'AGUARDANDO_PAGAMENTO') return null;
  p.status = 'PAGO'; p.pagoEm = agoraIso;
  p.historico.push({ id: proximoUuid(estado), statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'PAGO', autorPapel: 'SISTEMA', observacao, criadoEm: agoraIso });
  const ops = estado.usuarios.filter((u) => u.ativo && u.papel === 'OPERADOR_LOGISTICO').map((u) => u.id);
  const evCliente = publicarEventoSse(estado, [reg.usuarioId], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: p.id, numeroPedido: p.numero, statusNovo: 'PAGO', titulo: `Pedido #${p.numero} pago`, texto: 'Seu Pagamento foi aprovado e o Pedido seguiu para separação.', criadoEm: agoraIso }, agoraMs);
  registrarNotificacao(estado, ops, { tipo: 'PEDIDO_PAGO', pedidoId: p.id, numeroPedido: p.numero, statusNovo: 'PAGO', titulo: `Novo pedido pago #${p.numero}`, texto: 'Pedido pago pronto para separação.', criadoEm: agoraIso }, agoraMs);
  return evCliente;
}
function validarEntradaPagamento(corpo, pedido, agoraMs) {
  if (!semExtras(corpo, new Set(['forma', 'parcelas', 'cartao'])) || !FORMAS.has(corpo?.forma)) return { falha: erro(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe forma de pagamento válida.') };
  const forma = corpo.forma, parcelas = corpo.parcelas === undefined ? 1 : corpo.parcelas;
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 12) return { falha: erro(400, 'VALIDACAO_ENTRADA', 'Parcelas inválidas', 'Informe parcelas entre 1 e 12.') };
  if (forma !== 'CARTAO_CREDITO') return parcelas !== 1 ? { falha: erro(422, 'PARCELAMENTO_INVALIDO', 'Parcelamento inválido', 'PIX e boleto aceitam apenas 1 parcela.') } : corpo.cartao !== undefined ? { falha: erro(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Dados de cartão são aceitos apenas para CARTAO_CREDITO.') } : { forma, parcelas: 1, cartao: null };
  if (parcelas > 1 && Math.floor(pedido.totalCentavos / parcelas) < CONFIGURACAO_LOJA_INICIAL.parcelaMinimaCentavos) return { falha: erro(422, 'PARCELAMENTO_INVALIDO', 'Parcelamento inválido', 'Valor da parcela abaixo do mínimo permitido.') };
  const c = corpo.cartao, dt = new Date(agoraMs), ano = dt.getUTCFullYear(), mes = dt.getUTCMonth() + 1;
  if (!semExtras(c, new Set(['numero', 'nomeTitular', 'validadeMes', 'validadeAno', 'cvv'])) || !luhnValido(c.numero) || typeof c.nomeTitular !== 'string' || c.nomeTitular.trim().length < 2 || c.nomeTitular.length > 100 || !Number.isInteger(c.validadeMes) || c.validadeMes < 1 || c.validadeMes > 12 || !Number.isInteger(c.validadeAno) || c.validadeAno < 2026 || c.validadeAno > 2099 || c.validadeAno < ano || (c.validadeAno === ano && c.validadeMes < mes) || typeof c.cvv !== 'string' || !/^[0-9]{3,4}$/.test(c.cvv)) return { falha: erro(400, 'VALIDACAO_ENTRADA', 'Dados do cartão inválidos', 'Verifique número (Luhn), titular, validade e CVV.') };
  return { forma, parcelas, cartao: c };
}
function criarPagamento(pedidoId, headers, corpo, estado, agoraMs) {
  const auth = autenticar(headers, estado, agoraMs, true); if (auth.falha) return auth.falha;
  const chave = header(headers, 'idempotency-key')?.trim();
  if (!chave) return erro(400, 'IDEMPOTENCY_KEY_AUSENTE', 'Idempotency-Key ausente', 'Cabeçalho Idempotency-Key obrigatório.');
  if (!UUID_RE.test(chave)) return erro(400, 'VALIDACAO_ENTRADA', 'Idempotency-Key inválida', 'Idempotency-Key deve ser um UUID válido.');
  const reg = estado.pedidos.get(pedidoId);
  if (!reg || reg.usuarioId !== auth.usuario.id) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.');
  const pedido = reg.pedido, ent = validarEntradaPagamento(corpo, pedido, agoraMs); if (ent.falha) return ent.falha;
  const kIdemp = `${auth.usuario.id}:${pedido.id}:${chave.toLowerCase()}`, hashCorpo = sha256(ent), regIdemp = estado.idempotenciaPagamentos.get(kIdemp);
  if (regIdemp && agoraMs < regIdemp.expiraEmMs) return regIdemp.hashCorpo !== hashCorpo ? erro(422, 'IDEMPOTENCIA_CORPO_DIFERENTE', 'Corpo divergente', 'Idempotency-Key reutilizada com dados diferentes.') : regIdemp.resposta;
  estado.idempotenciaPagamentos.delete(kIdemp);
  if (pedido.status !== 'AGUARDANDO_PAGAMENTO') return erro(409, 'TRANSICAO_INVALIDA', 'Pedido não aguardando pagamento', 'Este pedido não aceita novas tentativas de pagamento.');
  const prazoMs = Date.parse(pedido.prazoPagamentoEm);
  if (Number.isFinite(prazoMs) && agoraMs > prazoMs) return erro(409, 'PRAZO_PAGAMENTO_EXPIRADO', 'Prazo expirado', 'O prazo de pagamento deste pedido venceu.');
  if ((pedido.formaPagamento === 'BOLETO') !== (ent.forma === 'BOLETO')) return erro(409, 'FORMA_PAGAMENTO_NAO_PERMITIDA', 'Forma de pagamento não permitida', 'Não é permitido trocar de ou para boleto após a criação do pedido.');
  const pendente = pedido.pagamentos.find((p) => p.status === 'PENDENTE');
  if (pendente) {
    if (ent.forma === 'PIX' && pendente.forma === 'PIX') { const resp = { status: 201, corpo: pendente, headers: { 'Idempotency-Key': chave } }; estado.idempotenciaPagamentos.set(kIdemp, { hashCorpo, resposta: resp, expiraEmMs: agoraMs + TTL_MS }); return resp; }
    return erro(409, 'PAGAMENTO_PENDENTE_EXISTENTE', 'Pagamento pendente existente', 'Já existe uma tentativa de pagamento em aberto para este pedido.');
  }
  const id = proximoUuid(estado), criadoEm = new Date(agoraMs).toISOString();
  const base = { id, pedidoId: pedido.id, forma: ent.forma, status: 'PENDENTE', valorCentavos: pedido.totalCentavos, parcelas: ent.parcelas, cartaoBandeira: null, cartaoUltimos4: null, pixCopiaECola: null, boletoLinhaDigitavel: null, expiraEm: null, motivoRecusa: null, aprovadoEm: null, criadoEm };
  if (ent.forma === 'PIX') {
    base.pixCopiaECola = `00020126580014BR.GOV.BCB.PIX0136${id}5204000053039865802BR5916VOLT ELETRONICOS6009SAO PAULO62070503***6304ABCD`;
    base.expiraEm = new Date(Number.isFinite(prazoMs) ? Math.min(prazoMs, agoraMs + PRAZO_PIX_MS) : agoraMs + PRAZO_PIX_MS).toISOString();
  } else if (ent.forma === 'BOLETO') {
    base.boletoLinhaDigitavel = `34191.09008 61207.954736 12345.678901 1 ${String(pedido.numero).padStart(4, '0')}${String(pedido.totalCentavos).padStart(10, '0')}`;
    base.expiraEm = new Date(Number.isFinite(prazoMs) ? Math.min(prazoMs, agoraMs + PRAZO_BOLETO_MS) : agoraMs + PRAZO_BOLETO_MS).toISOString();
  } else {
    const num = ent.cartao.numero, regra = CARTOES_TESTE[num] ?? { bandeira: num.startsWith('4') ? 'VISA' : num.startsWith('5') ? 'MASTERCARD' : 'OUTRA', resultado: 'RECUSADO', motivo: 'Cartão não reconhecido no ambiente de testes' };
    if (regra.resultado === 'TIMEOUT_APROVADO' && !estado.timeoutCartaoVisto.has(kIdemp)) { estado.timeoutCartaoVisto.add(kIdemp); return erro(504, 'ERRO_INTERNO', 'Tempo limite do gateway', 'Gateway não respondeu. Repita com a mesma Idempotency-Key.'); }
    base.cartaoBandeira = regra.bandeira; base.cartaoUltimos4 = num.slice(-4);
    if (regra.resultado === 'APROVADO' || regra.resultado === 'TIMEOUT_APROVADO') { base.status = 'APROVADO'; base.aprovadoEm = criadoEm; aprovarPedido(estado, reg, 'Pagamento com cartão aprovado', criadoEm, agoraMs); }
    else { base.status = 'RECUSADO'; base.motivoRecusa = regra.motivo; publicarEventoSse(estado, [reg.usuarioId], { tipo: 'PAGAMENTO_RECUSADO', pedidoId: pedido.id, numeroPedido: pedido.numero, statusNovo: null, titulo: `Pagamento recusado no Pedido #${pedido.numero}`, texto: regra.motivo, criadoEm }, agoraMs); }
  }
  pedido.pagamentos.push(base);
  const resposta = { status: 201, corpo: base, headers: { 'Idempotency-Key': chave } };
  estado.idempotenciaPagamentos.set(kIdemp, { hashCorpo, resposta, expiraEmMs: agoraMs + TTL_MS });
  return resposta;
}
function localizarPedidoWebhook(corpo, estado) {
  const porPedidoId = typeof corpo.pedidoId === 'string' && corpo.pedidoId.trim().length > 0;
  if (porPedidoId || Number.isInteger(corpo.numeroPedido)) {
    const reg = porPedidoId ? estado.pedidos.get(corpo.pedidoId) : [...estado.pedidos.values()].find((r) => r.pedido.numero === corpo.numeroPedido);
    if (!reg) return { falha: erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.') };
    const pag = corpo.pagamentoId ? reg.pedido.pagamentos.find((p) => p.id === corpo.pagamentoId) : [...reg.pedido.pagamentos].reverse().find((p) => p.status === 'PENDENTE') ?? reg.pedido.pagamentos.at(-1);
    return pag ? { reg, pag } : { falha: erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pagamento não encontrado', 'Pedido sem pagamento.') };
  }
  const alvoId = corpo.pagamentoId.toLowerCase();
  for (const reg of estado.pedidos.values()) {
    const pag = reg.pedido.pagamentos.find((p) => p.id.toLowerCase() === alvoId);
    if (pag) return { reg, pag };
  }
  return { falha: erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pagamento não encontrado', 'Pagamento inexistente.') };
}
function processarWebhookTeste(corpo, estado, agoraMs) {
  const temId = Boolean(corpo && typeof corpo === 'object' && !Array.isArray(corpo) && ((typeof corpo.pedidoId === 'string' && corpo.pedidoId.trim().length > 0) || Number.isInteger(corpo.numeroPedido) || (typeof corpo.pagamentoId === 'string' && UUID_RE.test(corpo.pagamentoId))));
  if (!temId || !TIPOS_WEBHOOK.has(corpo.tipo)) return erro(400, 'VALIDACAO_ENTRADA', 'Webhook inválido', 'Informe pedidoId, numeroPedido ou pagamentoId e tipo PAGAMENTO_APROVADO|PAGAMENTO_RECUSADO|PAGAMENTO_EXPIRADO.');
  const achado = localizarPedidoWebhook(corpo, estado); if (achado.falha) return achado.falha;
  const { reg, pag } = achado, pedido = reg.pedido;
  if (pag.status === 'APROVADO' || pag.status === 'ESTORNADO') return { status: 200, corpo: { recebido: true, duplicado: true, pedidoId: pedido.id, pagamentoId: pag.id, statusPagamento: pag.status, statusPedido: pedido.status } };
  const agoraIso = new Date(agoraMs).toISOString(); let evento = null;
  if (corpo.tipo === 'PAGAMENTO_APROVADO') { pag.status = 'APROVADO'; pag.aprovadoEm = agoraIso; evento = aprovarPedido(estado, reg, 'Pagamento aprovado via webhook', agoraIso, agoraMs); }
  else if (corpo.tipo === 'PAGAMENTO_RECUSADO') { pag.status = 'RECUSADO'; pag.motivoRecusa = typeof corpo.motivo === 'string' && corpo.motivo.trim() ? corpo.motivo.trim() : 'Pagamento recusado pelo gateway'; evento = publicarEventoSse(estado, [reg.usuarioId], { tipo: 'PAGAMENTO_RECUSADO', pedidoId: pedido.id, numeroPedido: pedido.numero, statusNovo: null, titulo: `Pagamento recusado no Pedido #${pedido.numero}`, texto: pag.motivoRecusa, criadoEm: agoraIso }, agoraMs); }
  else {
    pag.status = 'EXPIRADO';
    if (pedido.status === 'AGUARDANDO_PAGAMENTO') {
      pedido.status = 'CANCELADO'; pedido.canceladoEm = agoraIso; pedido.motivoCancelamento = 'Prazo de Pagamento esgotado';
      pedido.historico.push({ id: proximoUuid(estado), statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'CANCELADO', autorPapel: 'SISTEMA', observacao: 'Prazo de Pagamento esgotado', criadoEm: agoraIso });
      const est = obterEstadoEstoque(estado); pedido.itens.forEach((it) => est.devolver(it.produtoId, it.quantidade));
      if (pedido.cupomCodigo) estado.usosCupom?.delete(`${reg.usuarioId}:${pedido.cupomCodigo}`);
      evento = publicarEventoSse(estado, [reg.usuarioId], { tipo: 'PEDIDO_STATUS_ALTERADO', pedidoId: pedido.id, numeroPedido: pedido.numero, statusNovo: 'CANCELADO', titulo: `Pedido #${pedido.numero} cancelado`, texto: 'Prazo de Pagamento esgotado.', criadoEm: agoraIso }, agoraMs);
    }
  }
  return { status: 200, corpo: { recebido: true, pedidoId: pedido.id, pagamentoId: pag.id, statusPagamento: pag.status, statusPedido: pedido.status, evento } };
}
export function aplicarCenarioPagamentos(corpo, estado) {
  if (typeof corpo?.tipo !== 'string' || corpo.tipo.trim().toUpperCase() !== 'PRAZO_PAGAMENTO_EXPIRADO') return null;
  garantirEstadoPagamentos(estado); const reg = estado.pedidos.get(corpo.pedidoId);
  if (!reg) return { erro: 'Pedido não encontrado.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
  reg.pedido.prazoPagamentoEm = new Date(Date.now() - 60_000).toISOString();
  return { configurado: true, tipo: 'PRAZO_PAGAMENTO_EXPIRADO', pedidoId: reg.pedido.id };
}
/** @param {{ metodo: string, caminho: string, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularPagamentos({ metodo, caminho, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const rota = caminho.startsWith('/v1/') ? caminho.slice(3) : caminho; garantirEstadoPagamentos(estado);
  if (metodo === 'POST' && rota === '/__webhook') return processarWebhookTeste(corpo, estado, agoraMs);
  const m = rota.match(/^\/pedidos\/([^/]+)\/pagamentos(?:\/([^/]+))?$/); if (!m) return null;
  const pedidoId = decodeURIComponent(m[1]), pagamentoId = m[2] ? decodeURIComponent(m[2]) : null;
  if (metodo === 'POST' && !pagamentoId) return criarPagamento(pedidoId, headers, corpo, estado, agoraMs);
  if (metodo !== 'GET') return null;
  const auth = autenticar(headers, estado, agoraMs, true); if (auth.falha) return auth.falha;
  const reg = estado.pedidos.get(pedidoId);
  if (!reg || reg.usuarioId !== auth.usuario.id) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.');
  if (!pagamentoId) return { status: 200, corpo: { itens: reg.pedido.pagamentos } };
  const pag = reg.pedido.pagamentos.find((p) => p.id === pagamentoId);
  return pag ? { status: 200, corpo: pag } : erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pagamento não encontrado', 'Tentativa de pagamento inexistente.');
}
/** @param {{ req: { headers?: Record<string, string>, on: (ev: string, fn: () => void) => void }, res: { writableEnded?: boolean, writeHead: (status: number, headers: Record<string, string>) => void, flushHeaders?: () => void, write: (chunk: string) => void, end: (chunk?: string) => void, on?: (ev: string, fn: () => void) => void }, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, correlationId?: string, agoraMs?: number, heartbeatMs?: number }} params */
export function abrirStreamSse({ req, res, estado, correlationId = '00000000-0000-4000-8000-000000000000', agoraMs = Date.now(), heartbeatMs = 15_000 }) {
  garantirEstadoPagamentos(estado); const auth = autenticar(req.headers, estado, agoraMs, false); if (auth.falha) return auth.falha;
  if ([...estado.sseClientes].filter((c) => c.usuarioId === auth.usuario.id).length >= MAX_SSE) return erro(429, 'LIMITE_CONEXOES_SSE', 'Limite de conexões SSE', 'Máximo de 5 conexões SSE simultâneas.');
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no', 'X-Correlation-Id': correlationId });
  res.flushHeaders?.();
  res.write(': ok\n\n');
  const lastRaw = header(req.headers, 'last-event-id')?.trim();
  if (lastRaw && /^[0-9]+$/.test(lastRaw)) { const lastId = Number(lastRaw); for (const item of estado.eventosSse) { if (item.destinatarios.has(auth.usuario.id) && agoraMs - item.criadoEmMs <= TTL_MS && item.evento.sequencia > lastId) res.write(formatarSse(item.evento)); } }
  const timer = setInterval(() => { if (!res.writableEnded) res.write(': ping\n\n'); }, heartbeatMs); timer.unref?.();
  const cliente = { usuarioId: auth.usuario.id, res, timer }; estado.sseClientes.add(cliente);
  const fechar = () => { clearInterval(timer); estado.sseClientes.delete(cliente); if (!res.writableEnded) res.end(); };
  req.on('close', fechar); res.on?.('close', fechar); return { conectado: true, fechar };
}
export async function tratarRotaPagamentos({ req, res, estado, metodo, caminho, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  if (metodo === 'GET' && caminho === '/notificacoes/stream') { const r = abrirStreamSse({ req, res, estado, correlationId }); if (r?.problema) enviarProblema(res, { ...r.corpo, instance, correlationId }); return true; }
  if (!(metodo === 'POST' && caminho === '/__webhook') && !/^\/pedidos\/[^/]+\/pagamentos(?:\/[^/]+)?$/.test(caminho)) return false;
  let corpo = null;
  if (metodo === 'POST') { try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e.message, instance, correlationId }); return true; } }
  const saida = manipularPagamentos({ metodo, caminho, headers: req.headers, corpo, estado }); if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId }); else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
