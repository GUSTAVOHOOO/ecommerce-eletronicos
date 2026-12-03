// Stub stateful das rotas /pedidos* (Marco 2: UC-COM-01, RN-PED-01, RN-PED-04, RN-PED-06, RN-PED-07, D-16, ADR-0007).
import { createHash } from 'node:crypto';
import { CONFIGURACAO_LOJA_INICIAL, REGIOES_FRETE_INICIAIS } from './fixtures-marco1.mjs';
import { garantirEstadoCarrinho, obterEstadoEstoque } from './stub-carrinho.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, HASH_RE = /^[0-9a-f]{64}$/i;
const FORMAS = new Set(['PIX', 'CARTAO_CREDITO', 'BOLETO']), CENARIOS = new Set(['VALORES_ALTERADOS', 'ESTOQUE_INSUFICIENTE', 'LIMITE_PEDIDOS_PENDENTES', 'IDEMPOTENCIA_EM_ANDAMENTO']);
const TTL_IDEMP_MS = 24 * 60 * 60 * 1000, LOJA = Object.freeze({ razaoSocial: 'Volt Eletrônicos Ltda.', cnpj: '12.345.678/0001-99', endereco: 'Av. Paulista, 1000 - Bela Vista, São Paulo/SP, CEP 01310-100', contatoEmail: 'atendimento@volteletronicos.exemplo', contatoTelefone: '(11) 3000-4000' });
const erro = (status, codigo, title, detail, erros = [], extras = {}) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros, ...extras } });
const proximoUuid = (e) => `90000000-0000-4000-8000-${(e.sequencia++).toString(16).padStart(12, '0')}`;
const sha256 = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const header = (h, k) => { const f = Object.entries(h ?? {}).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1]; return Array.isArray(f) ? f[0] : f; };
const semExtras = (o, s) => Boolean(o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => s.has(k)));
const halfEven = (n, d) => { const q = Math.floor(n / d), x = (n % d) * 2; return x < d ? q : x > d ? q + 1 : q % 2 === 0 ? q : q + 1; };
const precoVigente = (p, ms) => (p.promocao && ms >= Date.parse(p.promocao.inicioEm) && ms <= Date.parse(p.promocao.fimEm) ? { preco: p.promocao.precoPromocionalCentavos, promoId: p.promocao.id } : { preco: p.precoOriginalCentavos, promoId: null });
export const garantirEstadoPedidos = (e) => (garantirEstadoCarrinho(e), (e.pedidos ??= new Map()), (e.idempotenciaPedidos ??= new Map()), (e.revisoesPedidos ??= new Map()), (e.cenariosPedidos ??= []), (e.usosCupom ??= new Set()), (e.numeroPedidoSeq ??= 100001), e);
const listarPendentes = (e, uid) => [...e.pedidos.values()].filter((r) => r.usuarioId === uid && r.pedido.status === 'AGUARDANDO_PAGAMENTO').map(({ pedido: p }) => ({ id: p.id, numero: p.numero, totalCentavos: p.totalCentavos, prazoPagamentoEm: p.prazoPagamentoEm }));
const consumirCenario = (e, f) => { const i = e.cenariosPedidos.findIndex(f); if (i === -1) return null; const c = e.cenariosPedidos[i]; if (c.restantes !== null && --c.restantes <= 0) e.cenariosPedidos.splice(i, 1); return c; };

function calcularParcelamento(total) {
  const min = CONFIGURACAO_LOJA_INICIAL.parcelaMinimaCentavos, opcoes = [];
  for (let p = 1; p <= 12; p += 1) { const vp = Math.floor(total / p); if (p > 1 && vp < min) break; opcoes.push({ parcelas: p, valorParcelaCentavos: vp, valorPrimeiraParcelaCentavos: total - vp * (p - 1), totalCentavos: total }); }
  return opcoes;
}
function autenticarCliente(headers, estado, ms, exigirEmail) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || ms >= reg.expiraEmMs) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erro(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const u = estado.usuarios.find((x) => x.id === reg.usuarioId && x.ativo);
  return !u ? { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') }
    : u.trocaSenhaObrigatoria ? { falha: erro(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') }
      : u.papel !== 'CLIENTE' ? { falha: erro(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a clientes.') }
        : exigirEmail && !u.emailVerificado ? { falha: erro(403, 'EMAIL_NAO_VERIFICADO', 'E-mail não verificado', 'Verifique seu e-mail para finalizar compras.') } : { usuario: u };
}
function validarEntrada(corpo, exigirHash) {
  const permitidos = new Set(['enderecoEntregaId', 'formaPagamento', 'parcelas', 'cupomCodigo', ...(exigirHash ? ['revisaoHash'] : [])]);
  const parcelas = corpo?.parcelas === undefined ? 1 : corpo.parcelas, cupom = corpo?.cupomCodigo;
  if (!semExtras(corpo, permitidos) || !UUID_RE.test(String(corpo?.enderecoEntregaId)) || !FORMAS.has(corpo?.formaPagamento) || !Number.isInteger(parcelas) || parcelas < 1 || parcelas > 12 || (cupom !== undefined && (typeof cupom !== 'string' || cupom.trim().length < 1 || cupom.length > 50)) || (exigirHash && (typeof corpo?.revisaoHash !== 'string' || !HASH_RE.test(corpo.revisaoHash)))) return { falha: erro(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Verifique endereço, forma de pagamento, parcelas e revisão.') };
  return { enderecoEntregaId: corpo.enderecoEntregaId, formaPagamento: corpo.formaPagamento, parcelas, cupomCodigo: cupom?.trim() || undefined, revisaoHash: corpo?.revisaoHash?.toLowerCase() };
}
function calcularRevisao(estado, usuario, ent, agoraMs) {
  const end = estado.enderecos.find((x) => x.id === ent.enderecoEntregaId && x.usuarioId === usuario.id);
  if (!end) return { falha: erro(404, 'RECURSO_NAO_ENCONTRADO', 'Endereço não encontrado', 'Endereço de entrega inexistente.') };
  const car = estado.carrinhosCliente.get(usuario.id);
  if (!car?.itens?.length) return { falha: erro(409, 'CARRINHO_VAZIO', 'Carrinho vazio', 'Adicione itens antes de finalizar.') };
  const itensSemEstoque = [], brutos = [];
  let subtotalCentavos = 0, subtotalSemPromo = 0, pesoTotalGramas = 0;
  for (const it of [...car.itens].sort((a, b) => a.produtoId.localeCompare(b.produtoId))) {
    const prod = estado.produtos.find((p) => p.id === it.produtoId);
    if (!prod?.ativo) return { falha: erro(409, 'PRODUTO_INDISPONIVEL', 'Produto indisponível', 'Remova produtos desativados do carrinho.') };
    if (it.quantidade > CONFIGURACAO_LOJA_INICIAL.maxUnidadesPorPedido) return { falha: erro(409, 'LIMITE_QUANTIDADE_PRODUTO', 'Limite excedido', 'Quantidade acima do permitido por pedido.') };
    if (it.quantidade > prod.estoqueDisponivel) { itensSemEstoque.push({ produtoId: prod.id, produtoNome: prod.nome, quantidadeSolicitada: it.quantidade, estoqueDisponivel: prod.estoqueDisponivel }); continue; }
    const { preco, promoId } = precoVigente(prod, agoraMs), bruto = preco * it.quantidade;
    subtotalCentavos += bruto; if (!promoId) subtotalSemPromo += bruto; pesoTotalGramas += prod.pesoGramas * it.quantidade;
    brutos.push({ prod, qtd: it.quantidade, preco, promoId, bruto });
  }
  if (itensSemEstoque.length) return { falha: erro(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente', 'Um ou mais produtos não possuem estoque suficiente.', [], { itensSemEstoque }) };
  let descontoCupomCentavos = 0, cupomCodigo = null, elegivel = () => true, base = subtotalCentavos;
  if (ent.cupomCodigo) {
    const cod = ent.cupomCodigo.toUpperCase(), c = estado.cupons.find((x) => x.codigo === cod);
    if (!c?.ativo || agoraMs < Date.parse(c.inicioEm) || agoraMs > Date.parse(c.fimEm)) return { falha: erro(422, 'CUPOM_INVALIDO', 'Cupom inválido', 'Cupom inexistente, inativo ou expirado.') };
    if (estado.usosCupom.has(`${usuario.id}:${cod}`)) return { falha: erro(422, 'CUPOM_JA_UTILIZADO', 'Cupom já utilizado', 'Este cupom já foi utilizado por sua conta.') };
    if (c.valorMinimoCentavos !== null && subtotalCentavos < c.valorMinimoCentavos) return { falha: erro(422, 'CUPOM_INVALIDO', 'Valor mínimo não atingido', 'Subtotal abaixo do mínimo do cupom.') };
    base = c.acumulavelComPromocao ? subtotalCentavos : subtotalSemPromo;
    if (base <= 0) return { falha: erro(422, 'CUPOM_INVALIDO', 'Cupom não aplicável', 'Nenhum item elegível para este cupom.') };
    descontoCupomCentavos = Math.min(c.tipo === 'VALOR_FIXO' ? c.valorCentavos : Math.min(halfEven(base * c.percentual, 100), c.tetoDescontoCentavos ?? Infinity), base);
    cupomCodigo = c.codigo; elegivel = (x) => (c.acumulavelComPromocao ? true : !x.promoId);
  }
  let restante = descontoCupomCentavos;
  const elegiveis = brutos.filter(elegivel);
  const itens = brutos.map((b) => {
    const idx = elegiveis.indexOf(b), desc = idx === -1 || base <= 0 ? 0 : idx === elegiveis.length - 1 ? restante : Math.min(restante, Math.floor((descontoCupomCentavos * b.bruto) / base));
    restante -= desc;
    return { produtoId: b.prod.id, produtoNome: b.prod.nome, produtoMarca: b.prod.marca, quantidade: b.qtd, precoUnitarioOriginalCentavos: b.prod.precoOriginalCentavos, precoUnitarioCentavos: b.preco, promocaoId: b.promoId, descontoCupomCentavos: desc, totalCentavos: b.bruto - desc, pesoUnitarioGramas: b.prod.pesoGramas };
  });
  const dig = end.regiaoFreteDigito ?? end.cep[0], reg = REGIOES_FRETE_INICIAIS[dig], subLiq = Math.max(0, subtotalCentavos - descontoCupomCentavos);
  const faixa = reg.faixas.find((f) => pesoTotalGramas >= f.pesoMinGramas && (f.pesoMaxGramas === null || pesoTotalGramas < f.pesoMaxGramas)) ?? reg.faixas.at(-1);
  const freteGratis = subLiq > CONFIGURACAO_LOJA_INICIAL.freteGratisAcimaDeCentavos, freteCentavos = freteGratis ? 0 : faixa.valorCentavos, totalCentavos = subLiq + freteCentavos;
  const opcoesParcelamento = calcularParcelamento(totalCentavos);
  if ((ent.formaPagamento !== 'CARTAO_CREDITO' && ent.parcelas !== 1) || (ent.formaPagamento === 'CARTAO_CREDITO' && !opcoesParcelamento.some((o) => o.parcelas === ent.parcelas))) return { falha: erro(422, 'PARCELAMENTO_INVALIDO', 'Parcelamento inválido', 'Opção de parcelamento não permitida para esta forma ou valor.') };
  const enderecoEntrega = { destinatario: end.destinatario, cep: end.cep, logradouro: end.logradouro, numero: end.numero, complemento: end.complemento, bairro: end.bairro, cidade: end.cidade, uf: end.uf };
  const revisaoHash = sha256({ usuarioId: usuario.id, enderecoEntregaId: end.id, enderecoEntrega, formaPagamento: ent.formaPagamento, parcelas: ent.parcelas, cupomCodigo, subtotalCentavos, descontoCupomCentavos, freteCentavos, totalCentavos, prazoEntregaDiasUteis: reg.prazoEntregaDiasUteis, itens });
  const revisao = { revisaoHash, formaPagamento: ent.formaPagamento, parcelas: ent.parcelas, opcoesParcelamento, subtotalCentavos, descontoCupomCentavos, cupomCodigo, freteCentavos, freteGratis, totalCentavos, pesoTotalGramas, regiaoFreteDigito: dig, prazoEntregaDiasUteis: reg.prazoEntregaDiasUteis, enderecoEntrega, itens };
  estado.revisoesPedidos.set(revisaoHash, revisao);
  return { revisao };
}
function montarProblemaCenario(c, estado, usuario, agoraMs) {
  if (c.tipo === 'IDEMPOTENCIA_EM_ANDAMENTO') return erro(409, 'IDEMPOTENCIA_EM_ANDAMENTO', 'Requisição em andamento', c.detail ?? 'Outra requisição com a mesma Idempotency-Key está em andamento.');
  if (c.tipo === 'LIMITE_PEDIDOS_PENDENTES') {
    const reais = listarPendentes(estado, usuario.id), pedidosPendentes = reais.length ? reais : [1, 2, 3].map((i) => ({ id: proximoUuid(estado), numero: 100000 + i, totalCentavos: 19900, prazoPagamentoEm: new Date(agoraMs + 1800_000).toISOString() }));
    return erro(409, 'LIMITE_PEDIDOS_PENDENTES', 'Limite de pedidos pendentes', c.detail ?? 'Limite de pedidos em Aguardando Pagamento atingido.', [], { limite: CONFIGURACAO_LOJA_INICIAL.maxPedidosAguardando, pedidosPendentes });
  }
  const car = estado.carrinhosCliente.get(usuario.id), prod = estado.produtos.find((p) => p.id === (c.produtoId ?? car?.itens?.[0]?.produtoId)) ?? estado.produtos[0];
  if (c.tipo === 'ESTOQUE_INSUFICIENTE') return erro(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente', c.detail ?? 'Estoque insuficiente para atender ao pedido.', [], { itensSemEstoque: [{ produtoId: prod.id, produtoNome: prod.nome, quantidadeSolicitada: car?.itens?.[0]?.quantidade ?? 1, estoqueDisponivel: 0 }] });
  const atual = precoVigente(prod, agoraMs).preco, novo = atual + 1000;
  return erro(409, 'VALORES_ALTERADOS', 'Valores do Pedido alterados', c.detail ?? 'Os valores do pedido mudaram desde a revisão.', [], { novosValores: { subtotalCentavos: novo, descontoCupomCentavos: 0, freteCentavos: 0, totalCentavos: novo, alteracoes: [{ produtoId: prod.id, motivo: 'Preço alterado antes da confirmação', precoAnteriorCentavos: atual, precoAtualCentavos: novo }] } });
}
export function aplicarCenarioPedidos(corpo, estado) {
  const tipo = typeof corpo?.tipo === 'string' ? corpo.tipo.trim().toUpperCase() : '';
  if (!CENARIOS.has(tipo)) return null;
  garantirEstadoPedidos(estado);
  const restantes = corpo.vezes === null ? null : Number.isInteger(corpo.vezes) && corpo.vezes >= 1 ? corpo.vezes : 1;
  estado.cenariosPedidos.push({ tipo, restantes, chave: typeof corpo.chave === 'string' ? corpo.chave.toLowerCase() : null, produtoId: corpo.produtoId ?? null, detail: typeof corpo.detail === 'string' ? corpo.detail : null });
  return { configurado: true, tipo, restantes };
}
function criarPedido(headers, corpo, estado, agoraMs) {
  const auth = autenticarCliente(headers, estado, agoraMs, true); if (auth.falha) return auth.falha;
  const chave = header(headers, 'idempotency-key')?.trim();
  if (!chave) return erro(400, 'IDEMPOTENCY_KEY_AUSENTE', 'Idempotency-Key ausente', 'Cabeçalho Idempotency-Key obrigatório.');
  if (!UUID_RE.test(chave)) return erro(400, 'VALIDACAO_ENTRADA', 'Idempotency-Key inválida', 'Idempotency-Key deve ser um UUID válido.');
  const ent = validarEntrada(corpo, true); if (ent.falha) return ent.falha;
  const chaveNorm = chave.toLowerCase(), cenAnd = consumirCenario(estado, (c) => c.tipo === 'IDEMPOTENCIA_EM_ANDAMENTO' && (!c.chave || c.chave === chaveNorm));
  if (cenAnd) return montarProblemaCenario(cenAnd, estado, auth.usuario, agoraMs);
  const kIdemp = `${auth.usuario.id}:${chaveNorm}`, hashCorpo = sha256({ ...ent, cupomCodigo: ent.cupomCodigo?.toUpperCase() ?? null }), regIdemp = estado.idempotenciaPedidos.get(kIdemp);
  if (regIdemp && agoraMs < regIdemp.expiraEmMs) {
    if (regIdemp.status === 'EM_ANDAMENTO') return erro(409, 'IDEMPOTENCIA_EM_ANDAMENTO', 'Requisição em andamento', 'Outra requisição com esta chave está em andamento.');
    return regIdemp.hashCorpo !== hashCorpo ? erro(422, 'IDEMPOTENCIA_CORPO_DIFERENTE', 'Corpo divergente', 'Idempotency-Key reutilizada com dados diferentes.') : regIdemp.resposta;
  }
  estado.idempotenciaPedidos.delete(kIdemp);
  const cen409 = consumirCenario(estado, (c) => c.tipo !== 'IDEMPOTENCIA_EM_ANDAMENTO' && (!c.chave || c.chave === chaveNorm));
  if (cen409) return montarProblemaCenario(cen409, estado, auth.usuario, agoraMs);
  const pendentes = listarPendentes(estado, auth.usuario.id);
  if (pendentes.length >= CONFIGURACAO_LOJA_INICIAL.maxPedidosAguardando) return erro(409, 'LIMITE_PEDIDOS_PENDENTES', 'Limite de pedidos pendentes', 'Limite de 3 pedidos em Aguardando Pagamento atingido.', [], { limite: CONFIGURACAO_LOJA_INICIAL.maxPedidosAguardando, pedidosPendentes: pendentes });
  const calc = calcularRevisao(estado, auth.usuario, ent, agoraMs); if (calc.falha) return calc.falha;
  const { revisao: rev } = calc;
  if (rev.revisaoHash !== ent.revisaoHash) {
    const ant = estado.revisoesPedidos.get(ent.revisaoHash);
    const alteracoes = ant ? rev.itens.filter((i) => ant.itens.find((a) => a.produtoId === i.produtoId)?.precoUnitarioCentavos !== i.precoUnitarioCentavos).map((i) => ({ produtoId: i.produtoId, motivo: 'Preço alterado desde a revisão', precoAnteriorCentavos: ant.itens.find((a) => a.produtoId === i.produtoId)?.precoUnitarioCentavos ?? null, precoAtualCentavos: i.precoUnitarioCentavos })) : [];
    if (!alteracoes.length) alteracoes.push({ produtoId: null, motivo: 'Valores da revisão alterados antes da confirmação', precoAnteriorCentavos: null, precoAtualCentavos: null });
    return erro(409, 'VALORES_ALTERADOS', 'Valores do Pedido alterados', 'Os valores mudaram desde a tela de revisão.', [], { novosValores: { subtotalCentavos: rev.subtotalCentavos, descontoCupomCentavos: rev.descontoCupomCentavos, freteCentavos: rev.freteCentavos, totalCentavos: rev.totalCentavos, alteracoes } });
  }
  const estoque = obterEstadoEstoque(estado), reservados = [];
  for (const it of rev.itens) {
    if (!estoque.reservar(it.produtoId, it.quantidade)) { reservados.forEach(([id, q]) => estoque.devolver(id, q)); return erro(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente', 'Estoque esgotado durante a reserva.', [], { itensSemEstoque: [{ produtoId: it.produtoId, produtoNome: it.produtoNome, quantidadeSolicitada: it.quantidade, estoqueDisponivel: estoque.obter(it.produtoId) }] }); }
    reservados.push([it.produtoId, it.quantidade]);
  }
  if (rev.cupomCodigo) estado.usosCupom.add(`${auth.usuario.id}:${rev.cupomCodigo}`);
  const criadoEm = new Date(agoraMs).toISOString(), prazoMs = rev.formaPagamento === 'BOLETO' ? 3 * 86400_000 : 30 * 60_000;
  const pedido = { id: proximoUuid(estado), numero: estado.numeroPedidoSeq++, status: 'AGUARDANDO_PAGAMENTO', formaPagamento: rev.formaPagamento, parcelas: rev.parcelas, subtotalCentavos: rev.subtotalCentavos, descontoCupomCentavos: rev.descontoCupomCentavos, cupomCodigo: rev.cupomCodigo, freteCentavos: rev.freteCentavos, freteGratis: rev.freteGratis, totalCentavos: rev.totalCentavos, pesoTotalGramas: rev.pesoTotalGramas, regiaoFreteDigito: rev.regiaoFreteDigito, prazoEntregaDiasUteis: rev.prazoEntregaDiasUteis, enderecoEntrega: { ...rev.enderecoEntrega }, prazoPagamentoEm: new Date(agoraMs + prazoMs).toISOString(), pagoEm: null, enviadoEm: null, entregueEm: null, canceladoEm: null, motivoCancelamento: null, transportadora: null, codigoRastreio: null, criadoEm, itens: rev.itens.map((i) => ({ id: proximoUuid(estado), ...i })), historico: [{ id: proximoUuid(estado), statusAnterior: null, statusNovo: 'AGUARDANDO_PAGAMENTO', autorPapel: 'CLIENTE', observacao: 'Pedido criado', criadoEm }], pagamentos: [], estornos: [] };
  estado.pedidos.set(pedido.id, { usuarioId: auth.usuario.id, clienteNome: auth.usuario.nome, pedido });
  const car = estado.carrinhosCliente.get(auth.usuario.id); if (car) car.itens = [];
  const resposta = { status: 201, corpo: pedido, headers: { 'Idempotency-Key': chave } };
  estado.idempotenciaPedidos.set(kIdemp, { hashCorpo, status: 'CONCLUIDO', resposta, expiraEmMs: agoraMs + TTL_IDEMP_MS });
  return resposta;
}
/** @param {{ metodo: string, caminho: string, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularPedidos({ metodo, caminho, headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const rota = caminho.startsWith('/v1/') ? caminho.slice(3) : caminho;
  if (rota !== '/pedidos' && !rota.startsWith('/pedidos/')) return null;
  garantirEstadoPedidos(estado);
  if (metodo === 'POST' && rota === '/pedidos/revisao') { const auth = autenticarCliente(headers, estado, agoraMs, true); if (auth.falha) return auth.falha; const ent = validarEntrada(corpo, false); if (ent.falha) return ent.falha; const calc = calcularRevisao(estado, auth.usuario, ent, agoraMs); return calc.falha ?? { status: 200, corpo: calc.revisao }; }
  if (metodo === 'POST' && rota === '/pedidos') return criarPedido(headers, corpo, estado, agoraMs);
  const m = metodo === 'GET' ? rota.match(/^\/pedidos\/([^/]+)(\/comprovante)?$/) : null;
  if (!m) return null;
  const auth = autenticarCliente(headers, estado, agoraMs, false); if (auth.falha) return auth.falha;
  const reg = estado.pedidos.get(decodeURIComponent(m[1]));
  if (!reg || reg.usuarioId !== auth.usuario.id) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Pedido não encontrado', 'Pedido inexistente.');
  const p = reg.pedido;
  return !m[2] ? { status: 200, corpo: p } : { status: 200, corpo: { loja: LOJA, pedidoId: p.id, numero: p.numero, criadoEm: p.criadoEm, clienteNome: reg.clienteNome, status: p.status, formaPagamento: p.formaPagamento, parcelas: p.parcelas, subtotalCentavos: p.subtotalCentavos, descontoCupomCentavos: p.descontoCupomCentavos, cupomCodigo: p.cupomCodigo, freteCentavos: p.freteCentavos, totalCentavos: p.totalCentavos, prazoEntregaDiasUteis: p.prazoEntregaDiasUteis, enderecoEntrega: p.enderecoEntrega, itens: p.itens, avisoGarantiaLegal: 'Garantia legal de 90 dias para produtos duráveis (CDC, art. 26, II).', avisoDireitoArrependimento: 'Direito de arrependimento em até 7 dias corridos após o recebimento (CDC, art. 49).' } };
}
export async function tratarRotaPedidos({ req, res, estado, metodo, caminho, instance, correlationId, enviarJson, lerCorpoJson }) {
  if (caminho !== '/pedidos' && !caminho.startsWith('/pedidos/')) return false;
  let corpo = null;
  if (metodo === 'POST') { try { corpo = await lerCorpoJson(req); } catch (e) { enviarJson(res, 400, { type: 'https://loja-eletronicos.local/erros/validacao-entrada', title: 'JSON inválido', status: 400, detail: e.message, instance, correlationId, codigo: 'VALIDACAO_ENTRADA', erros: [] }, correlationId, { 'Content-Type': 'application/problem+json' }); return true; } }
  const saida = manipularPedidos({ metodo, caminho, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarJson(res, saida.status, { type: `https://loja-eletronicos.local/erros/${saida.corpo.codigo.toLowerCase().replace(/_/g, '-')}`, instance, correlationId, ...saida.corpo }, correlationId, { 'Content-Type': 'application/problem+json' });
  else enviarJson(res, saida.status, saida.corpo, correlationId, saida.headers ?? {});
  return true;
}
