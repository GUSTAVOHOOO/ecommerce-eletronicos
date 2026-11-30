// Stub stateful das rotas /carrinho* (Marco 2: UC-CAR-01, RN-CAR-01..05, RN-PED-03, D-05, D-25, D-42).
import { CONFIGURACAO_LOJA_INICIAL, REGIOES_FRETE_INICIAIS } from './fixtures-marco1.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, CEP_RE = /^[0-9]{8}$/;
const erro = (status, codigo, title, detail, erros = []) => ({ status, problema: true, corpo: { status, codigo, title, detail, erros } });
const proximoUuid = (e) => `90000000-0000-4000-8000-${(e.sequencia++).toString(16).padStart(12, '0')}`;
const header = (h, k) => { const v = h?.[k] ?? h?.[k.toLowerCase()]; return Array.isArray(v) ? v[0] : v; };
const semExtras = (o, set) => Boolean(o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => set.has(k)));
const acharProd = (e, id) => e.produtos.find((p) => p.id === id);
const halfEven = (n, d) => { const q = Math.floor(n / d), x = (n % d) * 2; return x < d ? q : x > d ? q + 1 : q % 2 === 0 ? q : q + 1; };
const precoVigente = (p, ms) => (p.promocao && ms >= Date.parse(p.promocao.inicioEm) && ms <= Date.parse(p.promocao.fimEm)
  ? { preco: p.promocao.precoPromocionalCentavos, promo: true } : { preco: p.precoOriginalCentavos, promo: false });

export const garantirEstadoCarrinho = (e) => ((e.carrinhosVisitante ??= new Map()), (e.carrinhosCliente ??= new Map()), e);
export const obterEstadoEstoque = (estado) => ({
  obter: (id) => acharProd(estado, id)?.estoqueDisponivel ?? 0,
  definir: (id, q) => { const p = acharProd(estado, id); if (!p || !Number.isInteger(q) || q < 0) return false; p.estoqueDisponivel = q; return true; },
  reservar: (id, q) => { const p = acharProd(estado, id); if (!p?.ativo || !Number.isInteger(q) || q < 1 || p.estoqueDisponivel < q) return false; p.estoqueDisponivel -= q; return true; },
  devolver: (id, q) => { const p = acharProd(estado, id); if (!p || !Number.isInteger(q) || q < 1) return false; p.estoqueDisponivel += q; return true; },
});

function autenticarCliente(headers, estado, ms) {
  const auth = header(headers, 'authorization');
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token Bearer ausente.') };
  const reg = estado.accessTokens.get(auth.slice(7).trim()), sessao = reg && estado.sessoes.get(reg.sessaoId);
  if (!reg || ms >= reg.expiraEmMs) return { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Token inválido ou expirado.') };
  if (!sessao || sessao.revogada) return { falha: erro(401, 'SESSAO_REVOGADA', 'Sessão revogada', 'Sessão encerrada.') };
  const u = estado.usuarios.find((x) => x.id === reg.usuarioId && x.ativo);
  return !u ? { falha: erro(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Usuário indisponível.') }
    : u.trocaSenhaObrigatoria ? { falha: erro(403, 'TROCA_SENHA_OBRIGATORIA', 'Troca obrigatória', 'Altere sua senha temporária.') }
      : u.papel !== 'CLIENTE' ? { falha: erro(403, 'ACESSO_NEGADO', 'Acesso negado', 'Operação restrita a clientes.') } : { usuario: u };
}
function resolverDono(headers, estado, ms) {
  if (header(headers, 'authorization') !== undefined) { const r = autenticarCliente(headers, estado, ms); return r.falha ? { falha: r.falha } : { tipo: 'cliente', usuario: r.usuario }; }
  const token = header(headers, 'x-carrinho-id');
  if (token && (typeof token !== 'string' || token.length < 16 || token.length > 128)) return { falha: erro(400, 'VALIDACAO_ENTRADA', 'Cabeçalho inválido', 'X-Carrinho-Id inválido.') };
  return { tipo: 'visitante', token: token || null };
}
function serializarCarrinho(estado, carrinho, { agoraMs, cupomCodigo, cep, avisosExtras = [], usuario = null }) {
  const itens = [], avisos = [...avisosExtras];
  let subtotalCentavos = 0, subtotalSemPromo = 0, pesoTotalGramas = 0;
  for (const item of carrinho?.itens ?? []) {
    const prod = acharProd(estado, item.produtoId), desativado = !prod?.ativo;
    const { preco, promo } = prod ? precoVigente(prod, agoraMs) : { preco: item.precoAdicionadoCentavos, promo: false };
    const precoAlterado = !desativado && preco !== item.precoAdicionadoCentavos, estoque = prod ? prod.estoqueDisponivel : 0;
    const estoqueInsuficiente = !desativado && item.quantidade > estoque, sub = desativado ? 0 : preco * item.quantidade;
    const img = prod?.imagens?.find((i) => i.principal) ?? prod?.imagens?.[0] ?? null;
    if (desativado) avisos.push({ tipo: 'PRODUTO_DESATIVADO', produtoId: item.produtoId, mensagem: 'Produto desativado e indisponível.' });
    else {
      subtotalCentavos += sub; if (!promo) subtotalSemPromo += sub; pesoTotalGramas += prod.pesoGramas * item.quantidade;
      if (precoAlterado) avisos.push({ tipo: 'PRECO_ALTERADO', produtoId: prod.id, mensagem: 'O preço deste produto foi alterado.' });
      if (estoqueInsuficiente) avisos.push({ tipo: 'ESTOQUE_INSUFICIENTE', produtoId: prod.id, mensagem: `Apenas ${estoque} unidade(s) disponível(is).` });
    }
    itens.push({ produtoId: item.produtoId, produtoNome: prod?.nome ?? 'Produto indisponível', produtoSlug: prod?.slug ?? 'produto-indisponivel', imagemPrincipalUrl: img?.url ?? null, quantidade: item.quantidade, precoAnteriorCentavos: item.precoAdicionadoCentavos, precoAtualCentavos: preco, precoAlterado, subtotalCentavos: sub, produtoDesativado: desativado, estoqueDisponivel: estoque, estoqueInsuficiente });
  }
  let descontoCupomCentavos = 0, cupomAplicado = null;
  if (cupomCodigo) {
    const cod = cupomCodigo.trim().toUpperCase(), cupom = estado.cupons.find((c) => c.codigo === cod);
    if (!cupom?.ativo || agoraMs < Date.parse(cupom.inicioEm) || agoraMs > Date.parse(cupom.fimEm)) return erro(422, 'CUPOM_INVALIDO', 'Cupom inválido', 'Cupom inexistente, inativo ou expirado.');
    if (usuario && estado.usosCupom?.has(`${usuario.id}:${cod}`)) return erro(422, 'CUPOM_JA_UTILIZADO', 'Cupom já utilizado', 'Cupom já utilizado.');
    if (cupom.valorMinimoCentavos !== null && subtotalCentavos < cupom.valorMinimoCentavos) return erro(422, 'CUPOM_INVALIDO', 'Valor mínimo não atingido', 'Subtotal abaixo do mínimo.');
    const base = cupom.acumulavelComPromocao ? subtotalCentavos : subtotalSemPromo;
    if (base <= 0) return erro(422, 'CUPOM_INVALIDO', 'Cupom não aplicável', 'Nenhum item elegível para este cupom.');
    descontoCupomCentavos = Math.min(cupom.tipo === 'VALOR_FIXO' ? cupom.valorCentavos : Math.min(halfEven(base * cupom.percentual, 100), cupom.tetoDescontoCentavos ?? Infinity), base);
    cupomAplicado = cupom.codigo;
  }
  const subLiq = Math.max(0, subtotalCentavos - descontoCupomCentavos);
  let freteSimulado = null;
  if (cep && pesoTotalGramas >= 1) {
    const digito = cep[0], reg = REGIOES_FRETE_INICIAIS[digito], lim = CONFIGURACAO_LOJA_INICIAL.freteGratisAcimaDeCentavos;
    const faixa = reg.faixas.find((f) => pesoTotalGramas >= f.pesoMinGramas && (f.pesoMaxGramas === null || pesoTotalGramas < f.pesoMaxGramas)) ?? reg.faixas.at(-1);
    const gratis = subLiq > lim;
    freteSimulado = { cep, regiaoFreteDigito: digito, pesoTotalGramas, valorCentavos: gratis ? 0 : faixa.valorCentavos, freteGratis: gratis, prazoEntregaDiasUteis: reg.prazoEntregaDiasUteis, faltaParaFreteGratisCentavos: gratis ? 0 : lim + 1 - subLiq };
  }
  return { status: 200, corpo: { id: carrinho?.id ?? null, tokenVisitante: carrinho?.tokenVisitante ?? null, itens, subtotalCentavos, descontoCupomCentavos, cupomAplicado, freteSimulado, totalEstimadoCentavos: subLiq + (freteSimulado?.valorCentavos ?? 0), avisos } };
}
export function aplicarCenarioCarrinho(corpo, estado) {
  const tipo = typeof corpo?.tipo === 'string' ? corpo.tipo.trim().toUpperCase() : '';
  if (!['PRECO_ALTERADO', 'ESTOQUE_REDUZIDO', 'PRODUTO_DESATIVADO'].includes(tipo)) return null;
  const prod = estado.produtos.find((p) => (corpo.produtoId && p.id === corpo.produtoId) || (corpo.slug && p.slug === corpo.slug));
  if (!prod) return { erro: 'Produto não encontrado para cenário D-25.', status: 404, codigo: 'RECURSO_NAO_ENCONTRADO' };
  if (tipo === 'PRECO_ALTERADO') { const n = corpo.precoCentavos ?? corpo.novoPrecoCentavos; prod.precoOriginalCentavos = Number.isInteger(n) && n >= 1 ? n : precoVigente(prod, Date.now()).preco + 2000; prod.promocao = null; }
  else if (tipo === 'ESTOQUE_REDUZIDO') { const q = corpo.estoqueDisponivel ?? corpo.estoque; prod.estoqueDisponivel = Number.isInteger(q) && q >= 0 ? q : 1; }
  else prod.ativo = false;
  return { configurado: true, tipo, produtoId: prod.id };
}
function unirCarrinhos(headers, estado, agoraMs) {
  const auth = autenticarCliente(headers, estado, agoraMs), token = header(headers, 'x-carrinho-id');
  if (auth.falha) return auth.falha;
  if (typeof token !== 'string' || token.length < 16 || token.length > 128) return erro(400, 'VALIDACAO_ENTRADA', 'Cabeçalho obrigatório', 'Informe X-Carrinho-Id válido.');
  const visitante = estado.carrinhosVisitante.get(token);
  if (!visitante) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Carrinho não encontrado', 'Carrinho de visitante inexistente.');
  let cliente = estado.carrinhosCliente.get(auth.usuario.id);
  if (!cliente) { cliente = { id: proximoUuid(estado), tokenVisitante: null, itens: [] }; estado.carrinhosCliente.set(auth.usuario.id, cliente); }
  const mapa = new Map(cliente.itens.map((i) => [i.produtoId, { ...i }]));
  for (const v of visitante.itens) {
    const a = mapa.get(v.produtoId);
    if (!a) { mapa.set(v.produtoId, { ...v }); continue; }
    const vig = acharProd(estado, v.produtoId), pAtual = vig ? precoVigente(vig, agoraMs).preco : a.precoAdicionadoCentavos;
    a.quantidade += v.quantidade;
    if (a.precoAdicionadoCentavos === pAtual && v.precoAdicionadoCentavos !== pAtual) a.precoAdicionadoCentavos = v.precoAdicionadoCentavos;
  }
  const avisos = [], finais = [];
  for (const item of mapa.values()) {
    const prod = acharProd(estado, item.produtoId);
    if (!prod?.ativo) { avisos.push({ tipo: 'PRODUTO_DESATIVADO', produtoId: item.produtoId, mensagem: 'Produto desativado removido na união.' }); continue; }
    const max = Math.min(prod.estoqueDisponivel, CONFIGURACAO_LOJA_INICIAL.maxUnidadesPorPedido);
    if (max <= 0) { avisos.push({ tipo: 'ESTOQUE_INSUFICIENTE', produtoId: prod.id, mensagem: 'Produto sem estoque removido na união.' }); continue; }
    if (item.quantidade > max) { item.quantidade = max; avisos.push({ tipo: 'QUANTIDADE_REDUZIDA', produtoId: prod.id, mensagem: `Quantidade ajustada para ${max}.` }); }
    if (precoVigente(prod, agoraMs).preco !== item.precoAdicionadoCentavos) avisos.push({ tipo: 'PRECO_ALTERADO', produtoId: prod.id, mensagem: 'Preço alterado.' });
    finais.push(item);
  }
  cliente.itens = finais; estado.carrinhosVisitante.delete(token);
  return { status: 200, corpo: { carrinho: serializarCarrinho(estado, cliente, { agoraMs, usuario: auth.usuario }).corpo, avisos } };
}
/** @param {{ metodo: string, caminho: string, query?: URLSearchParams, headers?: Record<string, string>, corpo?: Record<string, unknown> | null, estado: ReturnType<typeof import('./fixtures-marco1.mjs').criarEstadoInicialMarco1>, agoraMs?: number }} req */
export function manipularCarrinho({ metodo, caminho, query = new URLSearchParams(), headers = {}, corpo = null, estado, agoraMs = Date.now() }) {
  const rota = caminho.startsWith('/v1/') ? caminho.slice(3) : caminho;
  if (rota !== '/carrinho' && !rota.startsWith('/carrinho/')) return null;
  garantirEstadoCarrinho(estado);
  if (metodo === 'POST' && rota === '/carrinho/uniao') return unirCarrinhos(headers, estado, agoraMs);
  const dono = resolverDono(headers, estado, agoraMs);
  if (dono.falha) return dono.falha;
  const atual = () => (dono.tipo === 'cliente' ? estado.carrinhosCliente.get(dono.usuario.id) : dono.token ? estado.carrinhosVisitante.get(dono.token) : undefined);
  if (metodo === 'GET' && rota === '/carrinho') {
    const cupomCodigo = query.get('cupomCodigo') || undefined, cep = query.get('cep') || undefined;
    if ((cupomCodigo && cupomCodigo.length > 50) || (cep && !CEP_RE.test(cep))) return erro(400, 'VALIDACAO_ENTRADA', 'Parâmetro inválido', 'Verifique cupomCodigo e cep.');
    return serializarCarrinho(estado, atual(), { agoraMs, cupomCodigo, cep, usuario: dono.usuario ?? null });
  }
  if (metodo === 'POST' && rota === '/carrinho/itens') {
    if (!semExtras(corpo, new Set(['produtoId', 'quantidade'])) || !UUID_RE.test(String(corpo?.produtoId)) || !Number.isInteger(corpo?.quantidade) || Number(corpo?.quantidade) < 1) return erro(400, 'VALIDACAO_ENTRADA', 'Dados inválidos', 'Informe produtoId e quantidade >= 1.');
    const prod = acharProd(estado, corpo.produtoId);
    if (!prod) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Produto não encontrado', 'Produto inexistente.');
    if (!prod.ativo || prod.estoqueDisponivel <= 0) return !prod.ativo ? erro(409, 'PRODUTO_INDISPONIVEL', 'Produto desativado', 'Produto desativado.') : erro(409, 'ESTOQUE_INSUFICIENTE', 'Produto esgotado', 'Sem estoque disponível.');
    let carrinho = atual();
    if (!carrinho) {
      const id = proximoUuid(estado), tokenVisitante = dono.tipo === 'visitante' ? (dono.token ?? `car-${id}`) : null;
      carrinho = { id, tokenVisitante, itens: [] };
      if (dono.tipo === 'cliente') estado.carrinhosCliente.set(dono.usuario.id, carrinho); else estado.carrinhosVisitante.set(tokenVisitante, carrinho);
    }
    const max = Math.min(prod.estoqueDisponivel, CONFIGURACAO_LOJA_INICIAL.maxUnidadesPorPedido);
    const ex = carrinho.itens.find((i) => i.produtoId === prod.id), desejada = (ex?.quantidade ?? 0) + Number(corpo.quantidade), final = Math.min(desejada, max);
    const avisosExtras = final < desejada ? [{ tipo: 'QUANTIDADE_REDUZIDA', produtoId: prod.id, mensagem: `Quantidade limitada a ${max} unidade(s).` }] : [];
    if (ex) ex.quantidade = final; else carrinho.itens.push({ produtoId: prod.id, quantidade: final, precoAdicionadoCentavos: precoVigente(prod, agoraMs).preco });
    return serializarCarrinho(estado, carrinho, { agoraMs, avisosExtras, usuario: dono.usuario ?? null });
  }
  const m = rota.match(/^\/carrinho\/itens\/([^/]+)$/);
  if (!m || (metodo !== 'PATCH' && metodo !== 'DELETE')) return null;
  const produtoId = decodeURIComponent(m[1]), carrinho = atual(), idx = carrinho ? carrinho.itens.findIndex((i) => i.produtoId === produtoId) : -1;
  if (!UUID_RE.test(produtoId)) return erro(400, 'VALIDACAO_ENTRADA', 'ID inválido', 'produtoId deve ser UUID.');
  if (idx === -1) return erro(404, 'RECURSO_NAO_ENCONTRADO', 'Item não encontrado', 'Item não está no carrinho.');
  if (metodo === 'DELETE') { carrinho.itens.splice(idx, 1); return serializarCarrinho(estado, carrinho, { agoraMs, usuario: dono.usuario ?? null }); }
  if (!semExtras(corpo, new Set(['quantidade'])) || !Number.isInteger(corpo?.quantidade) || Number(corpo?.quantidade) < 1) return erro(400, 'VALIDACAO_ENTRADA', 'Quantidade inválida', 'Informe quantidade >= 1.');
  const prod = acharProd(estado, produtoId), qtd = Number(corpo.quantidade);
  if (!prod?.ativo) return erro(409, 'PRODUTO_INDISPONIVEL', 'Produto desativado', 'Remova o item indisponível.');
  if (qtd > CONFIGURACAO_LOJA_INICIAL.maxUnidadesPorPedido || qtd > prod.estoqueDisponivel) {
    return qtd > CONFIGURACAO_LOJA_INICIAL.maxUnidadesPorPedido ? erro(409, 'LIMITE_QUANTIDADE_PRODUTO', 'Limite excedido', 'Limite por pedido excedido.') : erro(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente', `Apenas ${prod.estoqueDisponivel} disponível(is).`);
  }
  carrinho.itens[idx].quantidade = qtd;
  return serializarCarrinho(estado, carrinho, { agoraMs, usuario: dono.usuario ?? null });
}
export async function tratarRotaCarrinho({ req, res, estado, metodo, caminho, url, instance, correlationId, enviarJson, enviarProblema, lerCorpoJson }) {
  if (caminho !== '/carrinho' && !caminho.startsWith('/carrinho/')) return false;
  let corpo = null;
  if (metodo === 'POST' || metodo === 'PATCH') {
    try { corpo = await lerCorpoJson(req); } catch (e) { enviarProblema(res, { status: 400, codigo: 'VALIDACAO_ENTRADA', title: 'JSON inválido', detail: e.message, instance, correlationId }); return true; }
  }
  const saida = manipularCarrinho({ metodo, caminho, query: url.searchParams, headers: req.headers, corpo, estado });
  if (!saida) return false;
  if (saida.problema) enviarProblema(res, { ...saida.corpo, instance, correlationId }); else enviarJson(res, saida.status, saida.corpo, correlationId);
  return true;
}
