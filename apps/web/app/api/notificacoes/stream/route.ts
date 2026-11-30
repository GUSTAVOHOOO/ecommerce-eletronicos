// [ADR-0006] [D-45] [D-52] [RNF-CON-06] [RNF-COM-04] Proxy SSE de notificações em tempo real.
import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import type { components } from '@loja/contrato';
import { requisitarBinarioApi } from '@/lib/api';
import { ehApiError } from '@/lib/api-error';
import { renovarSessao, type Sessao } from '@/lib/auth';
import { apagarSessao, gravarSessao, lerSessao } from '@/lib/cookie';
import { obterEnv } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type EventoSseSaida = components['schemas']['EventoSseSaida'];
const CAMINHO_SSE = '/notificacoes/stream' as const, ENCODER = new TextEncoder(), PING = ENCODER.encode(': ping\n\n');
const HEARTBEAT_MS = 15_000, MOCK_MS = 5_000;
const HEADERS_SSE = { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' } as const;
const validarLastEventId = (v: string | null) => { const s = v?.trim(); return s && /^\d+$/.test(s) && Number.isSafeInteger(Number(s)) ? s : undefined; };
const problema = (status: number, codigo: string, title: string, detail: string, correlationId: string, extras?: Record<string, string>) =>
  new NextResponse(
    JSON.stringify({ type: 'about:blank', title, status, detail, instance: '/api/notificacoes/stream', correlationId, codigo, erros: [] }),
    { status, headers: { 'Content-Type': 'application/problem+json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Correlation-Id': correlationId, ...extras } },
  );
function criarStreamSse(signal: AbortSignal, iniciar: (enviar: (chunk: Uint8Array) => void, fechar: () => void) => () => void) {
  let encerrado = false, timer: ReturnType<typeof setInterval> | null = null, desfazer: (() => void) | null = null;
  let ctrl: ReadableStreamDefaultController<Uint8Array> | undefined;
  const fechar = () => {
    if (encerrado) return;
    encerrado = true;
    if (timer !== null) { clearInterval(timer); timer = null; }
    signal.removeEventListener('abort', fechar);
    desfazer?.(); desfazer = null;
    try { ctrl?.close(); } catch { /* stream já fechado */ }
  };
  const enviar = (chunk: Uint8Array) => { if (!encerrado) try { ctrl?.enqueue(chunk); } catch { fechar(); } };
  return new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      if (signal.aborted) return fechar();
      signal.addEventListener('abort', fechar, { once: true });
      timer = setInterval(() => enviar(PING), HEARTBEAT_MS);
      desfazer = iniciar(enviar, fechar);
    },
    cancel: fechar,
  });
}
const criarStreamRepasse = (body: ReadableStream<Uint8Array> | null, signal: AbortSignal) =>
  criarStreamSse(signal, (enviar, fechar) => {
    if (!body) { fechar(); return () => {}; }
    let leitor: ReadableStreamDefaultReader<Uint8Array> | null = body.getReader();
    void (async () => {
      try {
        for (let r = await leitor.read(); !r.done && leitor; r = await leitor.read()) if (r.value?.byteLength) enviar(r.value);
      } catch { /* upstream falhou ou fechou: encerra limpo para EventSource reconectar */ } finally { fechar(); }
    })();
    return () => {
      const ativo = leitor; leitor = null;
      if (ativo) void ativo.cancel().catch(() => {}).finally(() => { try { ativo.releaseLock(); } catch { /* liberado */ } });
    };
  });
const criarStreamMock = (lastEventId: string | undefined, signal: AbortSignal) => {
  let seq = Number(lastEventId ?? 0);
  return criarStreamSse(signal, (enviar) => {
    const emitir = () => {
      const pago = (++seq) % 2 === 1;
      const evento: EventoSseSaida = {
        sequencia: seq, tipo: pago ? 'PEDIDO_STATUS_ALTERADO' : 'ESTORNO_CONCLUIDO',
        pedidoId: '019a0e20-2222-7000-8000-000000000001', numeroPedido: 100042, statusNovo: pago ? 'PAGO' : null,
        notificacaoId: '019a0e30-3333-7000-8000-000000000001', criadoEm: new Date().toISOString(),
        titulo: pago ? 'Pedido #100042 pago' : 'Estorno concluído',
        texto: pago ? 'Pagamento aprovado no modo simulado.' : 'Estorno concluído no modo simulado.',
      };
      enviar(ENCODER.encode(`id: ${seq}\nevent: ${evento.tipo}\ndata: ${JSON.stringify(evento)}\n\n`));
    };
    emitir();
    const timer = setInterval(emitir, MOCK_MS);
    return () => clearInterval(timer);
  });
};
export async function GET(request: NextRequest): Promise<NextResponse> {
  const cid = request.headers.get('x-correlation-id')?.trim();
  const correlationId = cid && /^[A-Za-z0-9._-]{1,128}$/.test(cid) ? cid : randomUUID();
  const sessao = lerSessao(request.cookies);
  let token = sessao.accessToken, renovada: Sessao | undefined;
  const tentarRenovar = async () => {
    if (renovada || !sessao.refreshToken) return undefined;
    renovada = await renovarSessao(sessao.refreshToken, request.headers);
    return renovada.accessToken;
  };
  if (!token) {
    try { token = await tentarRenovar(); } catch (erro) {
      const res = problema(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Sessão expirada.', correlationId);
      if (ehApiError(erro) && erro.status === 401) apagarSessao(res.cookies);
      return res;
    }
  }
  if (!token) return problema(401, 'NAO_AUTENTICADO', 'Não autenticado', 'Sessão ausente ou inválida.', correlationId);
  const lastEventId = validarLastEventId(request.headers.get('last-event-id'));
  const env = obterEnv();
  const responder = (stream: ReadableStream<Uint8Array>, corrId: string) => {
    const res = new NextResponse(stream, { status: 200, headers: { ...HEADERS_SSE, 'X-Correlation-Id': corrId } });
    if (renovada) gravarSessao(res.cookies, renovada);
    return res;
  };
  if (env.SSE_MOCK_ENABLED && env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'production') {
    return responder(criarStreamMock(lastEventId, request.signal), correlationId);
  }
  const abrir = (acesso: string) => requisitarBinarioApi({
    metodo: 'get', caminho: CAMINHO_SSE, cache: 'no-store', tokenAcesso: acesso, correlationId,
    accept: 'text/event-stream, application/problem+json;q=0.9', signal: request.signal, cabecalhosEntrada: request.headers,
    headersExtras: lastEventId !== undefined ? { 'Last-Event-ID': lastEventId } : undefined,
  });
  try {
    let resApi;
    try { resApi = await abrir(token); } catch (erro) {
      const novoToken = ehApiError(erro) && erro.status === 401 ? await tentarRenovar() : undefined;
      if (novoToken) resApi = await abrir(novoToken); else throw erro;
    }
    return responder(criarStreamRepasse(resApi.resposta.body, request.signal), resApi.correlationId);
  } catch (erro) {
    if (request.signal.aborted) return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    if (ehApiError(erro) && (erro.status === 401 || erro.status === 403 || erro.status === 429)) {
      const extras = erro.status === 429 && erro.retryAfterSegundos !== undefined ? { 'Retry-After': String(erro.retryAfterSegundos) } : undefined;
      const res = problema(erro.status, erro.codigo, erro.title, erro.detail, erro.correlationId, extras);
      if (erro.status === 401) apagarSessao(res.cookies);
      return res;
    }
    return problema(502, 'ERRO_INTERNO', 'Fluxo indisponível', 'Falha ao conectar ao fluxo SSE.', correlationId);
  }
}
