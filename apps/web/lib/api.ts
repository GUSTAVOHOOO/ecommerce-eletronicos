// [API-01] [API-06] [API-17] [AUTH-12] [DEC-01] Cliente HTTP único do BFF sobre fetch nativo.
import 'server-only';
import { randomUUID } from 'node:crypto';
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

export type RespostaSucessoContrato<
  Caminho extends CaminhoContrato,
  Metodo extends MetodoHttp,
> =
  | RespostaJsonPorCodigo<OperacaoContrato<Caminho, Metodo>, 200>
  | RespostaJsonPorCodigo<OperacaoContrato<Caminho, Metodo>, 201>
  | (OperacaoContrato<Caminho, Metodo> extends { responses: { 204: unknown } }
      ? void
      : never);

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
  let caminho = modelo;

  if (parametrosCaminho) {
    for (const [chave, valor] of Object.entries(parametrosCaminho)) {
      caminho = caminho.replace(`{${chave}}`, encodeURIComponent(String(valor)));
    }
  }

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

  return caminho.startsWith('/') ? caminho : `/${caminho}`;
}

function extrairRetryAfter(valorHeader: string | null): number | undefined {
  if (!valorHeader) return undefined;
  const segundos = Number(valorHeader);
  return Number.isFinite(segundos) && segundos >= 0 ? Math.ceil(segundos) : undefined;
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
      corpo = await resposta.json();
    } catch {
      corpo = null;
    }
  }

  if (ehObjetoRegistro(corpo)) {
    const {
      status,
      codigo,
      title,
      detail,
      correlationId,
      erros,
      type: _type,
      instance: _instance,
      ...extensoes
    } = corpo;
    void _type;
    void _instance;

    return new ApiError({
      status: typeof status === 'number' ? status : resposta.status,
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

/**
 * Executa chamada tipada contra a API REST NestJS (/v1) definida em `@loja/contrato`.
 * No Marco 1 os módulos de domínio (`lib/catalogo.ts`, `lib/auth.ts`, etc.) consumirão esta função
 * validando os payloads críticos com Zod 4 (`API-04`).
 */
export async function requisitarApi<
  Caminho extends CaminhoContrato,
  Metodo extends MetodoHttp,
>(
  opcoes: OpcoesRequisicaoApi<Caminho, Metodo>,
): Promise<ResultadoApi<RespostaSucessoContrato<Caminho, Metodo>>> {
  const env = obterEnv();
  const correlationId = opcoes.correlationId ?? randomUUID();
  const url = `${normalizarBaseUrl(env.API_BASE_URL)}${montarCaminho(
    String(opcoes.caminho),
    opcoes.parametrosCaminho,
    opcoes.consulta,
  )}`;

  const headers = new Headers(opcoes.headersExtras);
  headers.set('Accept', 'application/json');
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

  let body: string | undefined;
  if (opcoes.corpo !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(opcoes.corpo);
  }

  const init: RequestInit & { next?: { revalidate?: number; tags?: string[] } } = {
    method: opcoes.metodo.toUpperCase(),
    headers,
    body,
    redirect: 'error',
    signal: opcoes.signal,
  };

  if (opcoes.cache) {
    init.cache = opcoes.cache;
  }
  if (opcoes.next) {
    init.next = opcoes.next;
  }

  const resposta = await fetch(url, init);
  const correlationResposta = resposta.headers.get('x-correlation-id') ?? correlationId;

  if (!resposta.ok) {
    throw await lerErroResposta(resposta, correlationResposta);
  }

  if (resposta.status === 204) {
    return {
      dados: undefined as RespostaSucessoContrato<Caminho, Metodo>,
      status: resposta.status,
      correlationId: correlationResposta,
    };
  }

  const dados = (await resposta.json()) as RespostaSucessoContrato<Caminho, Metodo>;
  return {
    dados,
    status: resposta.status,
    correlationId: correlationResposta,
  };
}
