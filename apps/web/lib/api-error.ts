// [API-02] [API-18] Representação estruturada de Problem Details (RFC 9457) vinda da API NestJS.
import type { components } from '@loja/contrato';

export type CodigoErroApi = components['schemas']['CodigoErro'];
export type ErroCampoApi = components['schemas']['ErroCampo'];
export type ProblemaApi = components['schemas']['Problema'];

export interface ParametrosApiError {
  status: number;
  codigo: string;
  title: string;
  detail: string;
  correlationId: string;
  erros?: ErroCampoApi[];
  retryAfterSegundos?: number;
  extensoes?: Record<string, unknown>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly codigo: string;
  readonly title: string;
  readonly detail: string;
  readonly correlationId: string;
  readonly erros: ErroCampoApi[];
  readonly retryAfterSegundos?: number;
  readonly extensoes: Record<string, unknown>;

  constructor(params: ParametrosApiError) {
    super(params.detail || params.title || `Erro HTTP ${params.status}`);
    this.name = 'ApiError';
    this.status = params.status;
    this.codigo = params.codigo;
    this.title = params.title;
    this.detail = params.detail;
    this.correlationId = params.correlationId;
    this.erros = params.erros ?? [];
    this.retryAfterSegundos = params.retryAfterSegundos;
    this.extensoes = params.extensoes ?? {};
  }
}

export function ehApiError(erro: unknown): erro is ApiError {
  return erro instanceof ApiError;
}
