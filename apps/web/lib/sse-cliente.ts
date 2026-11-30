'use client';
// [ADR-0006] [UC-SIS-04] [RNF-DES-04] [D-45] Cliente EventSource único por aba com deduplicação por sequência.
import type { components } from '@loja/contrato';

export type TipoEventoSse = components['schemas']['TipoEventoOutbox'];
export type EventoSseSaida = components['schemas']['EventoSseSaida'];
export type AssinanteSse = (evento: EventoSseSaida) => void;

export const URL_STREAM_SSE = '/api/notificacoes/stream' as const;
export const TIPOS_EVENTO_SSE: readonly TipoEventoSse[] = [
  'PEDIDO_STATUS_ALTERADO', 'PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO', 'ESTOQUE_MINIMO_ATINGIDO', 'OCORRENCIA_ABERTA',
];
const TIPOS_VALIDOS = new Set<string>(TIPOS_EVENTO_SSE);
const assinantes = new Set<{ fn: AssinanteSse }>();
let fonte: EventSource | null = null;
let ultimaSequencia = 0;

function interpretarEvento(dadosBrutos: unknown): EventoSseSaida | null {
  if (typeof dadosBrutos !== 'string' || !dadosBrutos) return null;
  let bruto: unknown;
  try { bruto = JSON.parse(dadosBrutos); } catch { return null; }
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const r = bruto as Record<string, unknown>;
  const valido = typeof r.sequencia === 'number' && Number.isSafeInteger(r.sequencia) && r.sequencia > 0
    && typeof r.tipo === 'string' && TIPOS_VALIDOS.has(r.tipo)
    && typeof r.titulo === 'string' && typeof r.texto === 'string' && typeof r.criadoEm === 'string';
  return valido ? (r as EventoSseSaida) : null;
}

const aoReceberMensagem = (ev: Event) => {
  const evento = interpretarEvento((ev as MessageEvent).data);
  if (!evento || evento.sequencia <= ultimaSequencia) return;
  ultimaSequencia = evento.sequencia;
  for (const entrada of [...assinantes]) {
    try { entrada.fn(evento); } catch { /* isola falha de um assinante */ }
  }
};

function abrirConexao() {
  if (fonte || typeof EventSource !== 'function') return;
  const es = new EventSource(URL_STREAM_SSE);
  for (const tipo of TIPOS_EVENTO_SSE) es.addEventListener(tipo, aoReceberMensagem);
  es.addEventListener('message', aoReceberMensagem);
  fonte = es;
}

function fecharConexao() {
  if (!fonte) return;
  for (const tipo of TIPOS_EVENTO_SSE) fonte.removeEventListener(tipo, aoReceberMensagem);
  fonte.removeEventListener('message', aoReceberMensagem);
  fonte.close();
  fonte = null;
  ultimaSequencia = 0;
}

export function assinar(callback: AssinanteSse): () => void {
  const entrada = { fn: callback };
  assinantes.add(entrada);
  abrirConexao();
  return () => {
    if (!assinantes.delete(entrada)) return;
    if (assinantes.size === 0) fecharConexao();
  };
}
