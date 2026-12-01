// [API-01] [API-06] [API-17] [AUTH-12] [DEC-01] Cliente HTTP único do BFF sobre fetch nativo.
import 'server-only';
import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import type { paths } from '@loja/contrato';
import { ApiError, type ErroCampoApi } from '@/lib/api-error';
import { obterEnv } from '@/lib/env';

export type CaminhoContrato = keyof paths;
export type MetodoHttp = 'get' | 'post' | 'put' | 'patch' | 'delete';

type OperacaoContrato<
  Caminho extends CaminhoContrato,
  Metodo extends MetodoHttp,
> = paths[Caminho][Metodo];

type CorpoRequisicaoJson<Op> = Op extends {
  requestBody?: { content: { 'application/json': infer Body } };
}
  ? Body
  : never;

type RespostaJsonPorCodigo<Op, Codigo extends number> = Op extends {
  responses: Record<Codigo, { content: { 'application/json': infer Res } }>;
}
  ? Res
  : never;

export type RespostaSucessoContrato<Caminho extends CaminhoContrato, Metodo extends MetodoHttp> =
  | RespostaJsonPorCodigo<OperacaoContrato<Caminho, Metodo>, 200>
  | RespostaJsonPorCodigo<OperacaoContrato<Caminho, Metodo>, 201>
  | RespostaJsonPorCodigo<OperacaoContrato<Caminho, Metodo>, 202>
  | (OperacaoContrato<Caminho, Metodo> extends { responses: { 204: unknown } } ? void : never);

/** [API-06] Cache sempre explícito: proibido omitir política de cache/revalidação. */
export type PoliticaCacheFetch =
  | { cache: 'no-store'; next?: never }
  | { cache: 'force-cache'; next?: { tags?: string[] } }
  | { cache?: never; next: { revalidate: number; tags?: string[] } };

export type OpcoesRequisicaoApi<
  Caminho extends CaminhoContrato,
  Metodo extends MetodoHttp,
> = PoliticaCacheFetch & {
  metodo: Metodo;
  caminho: Caminho;
  parametrosCaminho?: Record<string, string | number>;
  consulta?: Record<string, string | number | boolean | undefined>;
  corpo?: CorpoRequisicaoJson<OperacaoContrato<Caminho, Metodo>>;
  tokenAcesso?: string;
  idempotencyKey?: string;
  carrinhoId?: string;
  correlationId?: string;
  signal?: AbortSignal;
  headersExtras?: Record<string, string>;
  cabecalhosEntrada?: Pick<Headers, 'get'>;
};

export interface ResultadoApi<T> {
  dados: T;
  status: number;
  correlationId: string;
}

function normalizarBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

function montarCaminho(
  modelo: string,
  parametrosCaminho?: Record<string, string | number>,
  consulta?: Record<string, string | number | boolean | undefined>,
): string {
  if (
    !modelo.startsWith('/') ||
    modelo.startsWith('//') ||
    /[\\?#%]/.test(modelo) ||
    modelo.split('/').some((parte) => parte === '.' || parte === '..')
  ) {
    throw new TypeError('Caminho da API deve ser interno e relativo à base');
  }
  let caminho = modelo;

  if (parametrosCaminho) {
    for (const [chave, valor] of Object.entries(parametrosCaminho)) {
      if (String(valor) === '.' || String(valor) === '..')
        throw new TypeError('Parâmetro de caminho inválido');
      caminho = caminho.replace(`{${chave}}`, encodeURIComponent(String(valor)));
    }
  }

  if (/[{}]/.test(caminho)) throw new TypeError('Parâmetro de caminho ausente');

  if (consulta) {
    const search = new URLSearchParams();
    for (const [chave, valor] of Object.entries(consulta)) {
      if (valor !== undefined) {
        search.set(chave, String(valor));
      }
    }
    const qs = search.toString();
    if (qs) {
      caminho = `${caminho}?${qs}`;
    }
  }

  return caminho;
}

function extrairRetryAfter(valorHeader: string | null): number | undefined {
  if (!valorHeader) return undefined;
  if (!/^\d+$/.test(valorHeader)) return undefined;
  const segundos = Number(valorHeader);
  return Number.isSafeInteger(segundos) ? segundos : undefined;
}

const LIMITE_JSON_BYTES = 1024 * 1024;
const TIMEOUT_JSON_MS = 15_000;
const HEADERS_PROTEGIDOS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'host',
  'forwarded',
  'x-api-key',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'x-ingress-client-ip',
  'x-bff-proxy-secret',
  'x-correlation-id',
  'idempotency-key',
  'x-carrinho-id',
]);

async function lerJsonLimitado(resposta: Response): Promise<unknown> {
  const tamanho = resposta.headers.get('content-length');
  if (tamanho && /^\d+$/.test(tamanho) && Number(tamanho) > LIMITE_JSON_BYTES) {
    void resposta.body?.cancel().catch(() => {});
    throw new RangeError('Resposta JSON excede o limite de 1 MiB');
  }
  if (!resposta.body) throw new SyntaxError('Resposta JSON vazia');
  const leitor = resposta.body.getReader();
  const decoder = new TextDecoder();
  let texto = '';
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > LIMITE_JSON_BYTES) {
        void leitor.cancel().catch(() => {});
        throw new RangeError('Resposta JSON excede o limite de 1 MiB');
      }
      texto += decoder.decode(value, { stream: true });
    }
    return JSON.parse(texto + decoder.decode());
  } finally {
    leitor.releaseLock();
  }
}

function ehObjetoRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function extrairErrosCampo(valor: unknown): ErroCampoApi[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter(
    (item): item is ErroCampoApi =>
      ehObjetoRegistro(item) &&
      typeof item.campo === 'string' &&
      typeof item.mensagem === 'string',
  );
}

async function lerErroResposta(
  resposta: Response,
  correlationIdFallback: string,
  signal: AbortSignal,
): Promise<ApiError> {
  const retryAfterSegundos = extrairRetryAfter(resposta.headers.get('retry-after'));
  const correlationHeader = resposta.headers.get('x-correlation-id') ?? correlationIdFallback;

  let corpo: unknown = null;
  const contentType = resposta.headers.get('content-type') ?? '';
  if (
    contentType.includes('application/problem+json') ||
    contentType.includes('application/json')
  ) {
    try {
      corpo = await lerJsonLimitado(resposta);
    } catch (erro) {
      if (signal.aborted || erro instanceof RangeError) throw erro;
      corpo = null;
    }
  }

  if (ehObjetoRegistro(corpo)) {
    const {
      status: _status,
      codigo,
      title,
      detail,
      correlationId,
      erros,
      type: _type,
      instance: _instance,
      ...extensoes
    } = corpo;
    void _status;
    void _type;
    void _instance;

    return new ApiError({
      status: resposta.status,
      codigo: typeof codigo === 'string' ? codigo : 'ERRO_INTERNO',
      title: typeof title === 'string' ? title : resposta.statusText || 'Erro na requisição',
      detail: typeof detail === 'string' ? detail : 'Não foi possível concluir a operação.',
      correlationId: typeof correlationId === 'string' ? correlationId : correlationHeader,
      erros: extrairErrosCampo(erros),
      retryAfterSegundos,
      extensoes,
    });
  }

  return new ApiError({
    status: resposta.status,
    codigo: 'ERRO_INTERNO',
    title: resposta.statusText || 'Erro na requisição',
    detail: 'Não foi possível concluir a operação.',
    correlationId: correlationHeader,
    retryAfterSegundos,
  });
}

async function abrirRespostaApi<Caminho extends CaminhoContrato, Metodo extends MetodoHttp>(
  opcoes: OpcoesRequisicaoApi<Caminho, Metodo> & { accept?: string; corpoFormData?: FormData },
): Promise<{ resposta: Response; correlationResposta: string; timer: ReturnType<typeof setTimeout> }> {
  const env = obterEnv();
  const correlationId = opcoes.correlationId ?? randomUUID();
  const url = `${normalizarBaseUrl(env.API_BASE_URL)}${montarCaminho(
    String(opcoes.caminho),
    opcoes.parametrosCaminho,
    opcoes.consulta,
  )}`;

  const extras = new Headers(opcoes.headersExtras);
  for (const nome of extras.keys()) {
    if (HEADERS_PROTEGIDOS.has(nome) || nome.startsWith('x-forwarded-')) {
      throw new TypeError(`Cabeçalho protegido: ${nome}`);
    }
  }
  const headers = extras;
  const ip = opcoes.cabecalhosEntrada?.get('x-ingress-client-ip');
  if (env.BFF_TRUST_INGRESS_CLIENT_IP && ip && isIP(ip)) {
    headers.set('X-Forwarded-For', ip);
    headers.set('X-BFF-Proxy-Secret', env.BFF_PROXY_SHARED_SECRET);
  }
  headers.set('Accept', opcoes.accept ?? 'application/json');
  headers.set('X-Correlation-Id', correlationId);

  if (opcoes.tokenAcesso) {
    headers.set('Authorization', `Bearer ${opcoes.tokenAcesso}`);
  }
  if (opcoes.idempotencyKey) {
    headers.set('Idempotency-Key', opcoes.idempotencyKey);
  }
  if (opcoes.carrinhoId) {
    headers.set('X-Carrinho-Id', opcoes.carrinhoId);
  }

  let body: BodyInit | undefined;
  if (opcoes.corpoFormData !== undefined) {
    body = opcoes.corpoFormData;
  } else if (opcoes.corpo !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(opcoes.corpo);
  }

  const timeout = new AbortController();
  const timer = setTimeout(
    () => timeout.abort(new DOMException('Tempo limite da API excedido', 'TimeoutError')),
    TIMEOUT_JSON_MS,
  );
  const signal = opcoes.signal ? AbortSignal.any([opcoes.signal, timeout.signal]) : timeout.signal;
  const init: RequestInit & { next?: { revalidate?: number; tags?: string[] } } = {
    method: opcoes.metodo.toUpperCase(),
    headers,
    body,
    redirect: 'error',
    signal,
  };

  if (opcoes.cache) {
    init.cache = opcoes.cache;
  }
  if (opcoes.next) {
    init.next = opcoes.next;
  }

  try {
    const resposta = await fetch(url, init);
    const correlationResposta = resposta.headers.get('x-correlation-id') ?? correlationId;

    if (!resposta.ok) {
      throw await lerErroResposta(resposta, correlationResposta, signal);
    }

    return { resposta, correlationResposta, timer };
  } catch (erro) {
    clearTimeout(timer);
    throw erro;
  }
}

/**
 * Executa chamada tipada contra a API REST NestJS (/v1) definida em `@loja/contrato`.
 * No Marco 1 os módulos de domínio (`lib/catalogo.ts`, `lib/auth.ts`, etc.) consumirão esta função
 * validando os payloads críticos com Zod 4 (`API-04`).
 */
export async function requisitarApi<Caminho extends CaminhoContrato, Metodo extends MetodoHttp>(
  opcoes: OpcoesRequisicaoApi<Caminho, Metodo>,
): Promise<ResultadoApi<RespostaSucessoContrato<Caminho, Metodo>>> {
  const { resposta, correlationResposta, timer } = await abrirRespostaApi(opcoes);
  try {
    if (resposta.status === 204) {
      return {
        dados: undefined as RespostaSucessoContrato<Caminho, Metodo>,
        status: resposta.status,
        correlationId: correlationResposta,
      };
    }

    const dados = (await lerJsonLimitado(resposta)) as RespostaSucessoContrato<Caminho, Metodo>;
    return {
      dados,
      status: resposta.status,
      correlationId: correlationResposta,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Executa chamada tipada com resposta binária/stream (ex.: imagens WebP) via cliente único do BFF. */
export async function requisitarBinarioApi<Caminho extends CaminhoContrato, Metodo extends MetodoHttp>(
  opcoes: OpcoesRequisicaoApi<Caminho, Metodo> & { accept?: string },
): Promise<{ resposta: Response; status: number; correlationId: string }> {
  const { resposta, correlationResposta, timer } = await abrirRespostaApi(opcoes);
  clearTimeout(timer);
  return { resposta, status: resposta.status, correlationId: correlationResposta };
}

/** Executa envio multipart/form-data via cliente único do BFF. */
export const requisitarMultipartApi = <Caminho extends CaminhoContrato, Metodo extends MetodoHttp>(
  opcoes: Omit<OpcoesRequisicaoApi<Caminho, Metodo>, 'corpo'> & { corpoFormData: FormData },
): Promise<ResultadoApi<RespostaSucessoContrato<Caminho, Metodo>>> =>
  requisitarApi(opcoes as OpcoesRequisicaoApi<Caminho, Metodo> & { corpoFormData: FormData });
