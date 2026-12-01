#!/usr/bin/env node
/**
 * Dá baixa (aprova, recusa ou expira) em um pagamento no stub local via `POST /__webhook`.
 * Uso: pnpm --filter web run pagamento:baixa -- <entrada> [--recusar [motivo] | --expirar]
 */
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const UUID_PADRAO = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const RE_PIX = new RegExp(`BR\\.GOV\\.BCB\\.PIX0136(${UUID_PADRAO})`, 'i');
const RE_LINK_PEDIDO = new RegExp(`^(?:https?:\\/\\/[^/?#]+)?\\/(?:(?:admin|operacao)\\/)?pedidos\\/(${UUID_PADRAO})(?:\\/comprovante)?\\/?(?:[?#].*)?$`, 'i');
const RE_LINK_CHECKOUT = new RegExp(`^(?:https?:\\/\\/[^/?#]+)?\\/checkout\\/(${UUID_PADRAO})\\/pagamento\\/?(?:[?#].*)?$`, 'i');
const RE_NUMERO = /^#?(\d+)$/;
const RE_UUID = new RegExp(`^${UUID_PADRAO}$`, 'i');

export const USO = [
  'Uso: pnpm --filter web run pagamento:baixa -- <entrada> [--recusar [motivo] | --expirar]',
  '',
  'Entradas aceitas (copie direto da tela):',
  '  1. Link do pedido:     http://127.0.0.1:3000/pedidos/<uuid> (ou /admin/pedidos/..., /operacao/pedidos/...)',
  '  2. PIX copia e cola:   00020126580014BR.GOV.BCB.PIX0136<uuid>...',
  '  3. Numero do pedido:   100001 ou #100001',
  '  4. UUID solto:         <uuid> (tenta pedidoId e, se 404, pagamentoId)',
  '',
  'Exemplos:',
  '  pnpm --filter web run pagamento:baixa -- #100001',
  '  pnpm --filter web run pagamento:baixa -- http://127.0.0.1:3000/pedidos/90000000-0000-4000-8000-000000000001',
  '  pnpm --filter web run pagamento:baixa -- #100001 --recusar "Saldo insuficiente"',
  '  pnpm --filter web run pagamento:baixa -- #100001 --expirar',
].join('\n');

/** @param {string} entradaRaw */
export function interpretarEntrada(entradaRaw) {
  const texto = typeof entradaRaw === 'string' ? entradaRaw.trim() : '';
  if (!texto) return null;
  const pix = texto.match(RE_PIX);
  if (pix?.[1]) return { origem: 'pix', payloads: [{ pagamentoId: pix[1].toLowerCase() }] };
  const link = texto.match(RE_LINK_PEDIDO) ?? texto.match(RE_LINK_CHECKOUT);
  if (link?.[1]) return { origem: 'link', payloads: [{ pedidoId: link[1].toLowerCase() }] };
  const num = texto.match(RE_NUMERO);
  if (num?.[1]) {
    const numeroPedido = Number(num[1]);
    return Number.isSafeInteger(numeroPedido) && numeroPedido > 0
      ? { origem: 'numero', numeroPedido, payloads: [{ numeroPedido }] }
      : null;
  }
  if (RE_UUID.test(texto)) {
    const id = texto.toLowerCase();
    return { origem: 'uuid', payloads: [{ pedidoId: id }, { pagamentoId: id }] };
  }
  return null;
}

/** @param {string[]} argv */
export function analisarArgumentos(argv) {
  let tipo = 'PAGAMENTO_APROVADO';
  /** @type {string | undefined} */
  let motivo;
  let ajuda = false;
  /** @type {string[]} */
  const posicionais = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--help' || arg === '-h') { ajuda = true; continue; }
    if (arg === '--expirar') {
      if (tipo === 'PAGAMENTO_RECUSADO') return { erro: 'Use apenas --recusar ou --expirar, nao ambos.' };
      tipo = 'PAGAMENTO_EXPIRADO';
      continue;
    }
    if (arg === '--recusar' || arg.startsWith('--recusar=')) {
      if (tipo === 'PAGAMENTO_EXPIRADO') return { erro: 'Use apenas --recusar ou --expirar, nao ambos.' };
      tipo = 'PAGAMENTO_RECUSADO';
      if (arg.startsWith('--recusar=')) { motivo = arg.slice(10).trim() || undefined; continue; }
      const prox = argv[i + 1];
      if (prox && prox !== '--' && !prox.startsWith('-') && posicionais.length > 0) { motivo = prox; i += 1; }
      continue;
    }
    if (arg.startsWith('-')) return { erro: `Opcao desconhecida: ${arg}. Use --help para ver o uso.` };
    posicionais.push(arg);
  }
  if (ajuda || (posicionais.length === 0 && tipo === 'PAGAMENTO_APROVADO')) return { ajuda: true };
  if (posicionais.length === 0) return { erro: 'Informe o link, PIX copia e cola, numero ou UUID do pedido.' };
  if (posicionais.length > 1) return { erro: 'Argumentos em excesso. Se o motivo tiver espacos, coloque entre aspas.' };
  const entrada = interpretarEntrada(posicionais[0]);
  if (!entrada) return { erro: `Entrada nao reconhecida: "${posicionais[0]}". Informe link do pedido, PIX copia e cola, numero (#100001) ou UUID.` };
  return { ajuda: false, entrada, tipo, motivo };
}

/** @param {Record<string, string | undefined>} [env] */
export function resolverUrlStub(env = process.env) {
  return (env.STUB_CONTROL_URL?.trim() || env.STUB_API_URL?.trim() || 'http://127.0.0.1:4011').replace(/\/+$/, '');
}

/** @param {Record<string, unknown>} corpo @param {number} [numeroConhecido] */
export function formatarSaida(corpo, numeroConhecido) {
  const evento = /** @type {{ numeroPedido?: number } | null | undefined} */ (corpo.evento);
  const numero = numeroConhecido ?? (typeof corpo.numeroPedido === 'number' ? corpo.numeroPedido : evento?.numeroPedido);
  const alvo = numero ? `Pedido #${numero}` : `Pedido ${String(corpo.pedidoId)}`;
  const statusPag = String(corpo.statusPagamento ?? '');
  const statusPed = String(corpo.statusPedido ?? '');
  if (corpo.duplicado) {
    const detalhe = statusPag === 'APROVADO' ? 'ja estava aprovado' : `ja estava ${statusPag.toLowerCase()}`;
    return `${alvo}: pagamento ${statusPag} (${detalhe}), pedido ${statusPed}.`;
  }
  return `${alvo}: pagamento ${statusPag}, pedido agora ${statusPed}.`;
}

/** @param {string} urlBase @param {Record<string, unknown>} payload */
function postarWebhook(urlBase, payload) {
  return new Promise((resolve, reject) => {
    const destino = new URL('/__webhook', urlBase);
    const body = JSON.stringify(payload);
    const client = destino.protocol === 'https:' ? https : http;
    const req = client.request(destino, {
      method: 'POST',
      timeout: 5000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const texto = Buffer.concat(chunks).toString('utf8');
        let corpo = {};
        try { corpo = texto ? JSON.parse(texto) : {}; } catch { corpo = { detail: texto }; }
        resolve({ status: res.statusCode ?? 500, corpo });
      });
    });
    req.once('timeout', () => { req.destroy(Object.assign(new Error('Tempo limite excedido'), { code: 'ETIMEDOUT' })); });
    req.once('error', reject);
    req.end(body);
  });
}

async function main() {
  const parsed = analisarArgumentos(process.argv.slice(2));
  if (parsed.ajuda) { process.stdout.write(`${USO}\n`); return; }
  if (parsed.erro || !parsed.entrada) { process.stderr.write(`Erro: ${parsed.erro}\n`); process.exitCode = 1; return; }
  const urlStub = resolverUrlStub();
  let resposta = null;
  for (const ident of parsed.entrada.payloads) {
    const corpo = { ...ident, tipo: parsed.tipo, ...(parsed.motivo ? { motivo: parsed.motivo } : {}) };
    try { resposta = await postarWebhook(urlStub, corpo); } catch (err) {
      const cod = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
      process.stderr.write(`Erro: stub fora do ar em ${urlStub}${cod ? ` (${cod})` : ''}. Suba com: pnpm --filter web run front:stub\n`);
      process.exitCode = 1;
      return;
    }
    if (resposta.status !== 404) break;
  }
  if (!resposta || resposta.status >= 400) {
    const c = /** @type {{ detail?: string, title?: string }} */ (resposta?.corpo ?? {});
    const msg = resposta?.status === 404 ? 'Pedido ou pagamento nao encontrado no stub.' : (c.detail || c.title || `Falha HTTP ${resposta?.status}`);
    process.stderr.write(`Erro: ${msg}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`${formatarSaida(resposta.corpo, parsed.entrada.numeroPedido)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main();
}
