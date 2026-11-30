'use client';
// [ADR-0006] [UC-SIS-04] [RNF-DES-04] [D-45] Cliente EventSource único por aba com deduplicação por sequência.
import type { components } from '@loja/contrato';

export type TipoEventoSse = components['schemas']['TipoEventoOutbox'];
export type EventoSseSaida = components['schemas']['EventoSseSaida'];
export type AssinanteSse = (evento: EventoSseSaida) => void;
export interface OpcoesAssinaturaSse { aoAbrir?: () => void }
export const URL_STREAM_SSE = '/api/notificacoes/stream' as const;
export const TIPOS_EVENTO_SSE: readonly TipoEventoSse[] = ['PEDIDO_STATUS_ALTERADO', 'PAGAMENTO_RECUSADO', 'ESTORNO_CONCLUIDO', 'ESTOQUE_MINIMO_ATINGIDO', 'OCORRENCIA_ABERTA'];

const TIPOS_VALIDOS = new Set<string>(TIPOS_EVENTO_SSE);
const assinantes = new Set<{ fn: AssinanteSse; aoAbrir?: () => void }>();
let fonte: EventSource | null = null, ultimaSequencia = 0;

function interpretarEvento(dados: unknown): EventoSseSaida | null {
  if (typeof dados !== 'string' || !dados) return null;
  let bruto: unknown;
  try { bruto = JSON.parse(dados); } catch { return null; }
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const r = bruto as Record<string, unknown>;
  const ok = typeof r.sequencia === 'number' && Number.isSafeInteger(r.sequencia) && r.sequencia > 0
    && typeof r.tipo === 'string' && TIPOS_VALIDOS.has(r.tipo) && typeof r.titulo === 'string' && typeof r.texto === 'string' && typeof r.criadoEm === 'string';
  return ok ? (r as EventoSseSaida) : null;
}
const chamarSeguro = (fn?: () => void) => { try { fn?.(); } catch { /* isola falha de assinante */ } };
const aoReceberMensagem = (ev: Event) => {
  const evento = interpretarEvento((ev as MessageEvent).data);
  if (!evento || evento.sequencia <= ultimaSequencia) return;
  ultimaSequencia = evento.sequencia;
  for (const e of [...assinantes]) chamarSeguro(() => e.fn(evento));
};
const aoAbrirConexao = () => { for (const e of [...assinantes]) chamarSeguro(e.aoAbrir); };

function alternarOuvintes(es: EventSource, metodo: 'addEventListener' | 'removeEventListener') {
  for (const tipo of TIPOS_EVENTO_SSE) es[metodo](tipo, aoReceberMensagem);
  es[metodo]('message', aoReceberMensagem);
  es[metodo]('open', aoAbrirConexao);
}
export function assinar(callback: AssinanteSse, opcoes?: OpcoesAssinaturaSse): () => void {
  const entrada = { fn: callback, aoAbrir: opcoes?.aoAbrir };
  const jaAberta = Boolean(fonte && fonte.readyState === (typeof EventSource === 'function' ? EventSource.OPEN : 1));
  assinantes.add(entrada);
  if (!fonte && typeof EventSource === 'function') { fonte = new EventSource(URL_STREAM_SSE); alternarOuvintes(fonte, 'addEventListener'); }
  if (jaAberta) chamarSeguro(entrada.aoAbrir);
  return () => {
    if (!assinantes.delete(entrada) || assinantes.size > 0 || !fonte) return;
    alternarOuvintes(fonte, 'removeEventListener');
    fonte.close(); fonte = null; ultimaSequencia = 0;
  };
}
