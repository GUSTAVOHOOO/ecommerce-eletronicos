import { HttpException, type HttpStatus } from '@nestjs/common';
import type { components } from '@loja/contrato';

export type CodigoErro = components['schemas']['CodigoErro'];
export type ErroCampo = components['schemas']['ErroCampo'];
export type ProblemaContrato = components['schemas']['Problema'];

export interface ProblemaExceptionOpcoes {
  status: HttpStatus | number;
  codigo: CodigoErro;
  title: string;
  detail: string;
  erros?: ErroCampo[];
  extensoes?: Record<string, unknown>;
}

/**
 * Exceção tipada de domínio e protocolo traduzida diretamente pelo filtro
 * global em Problem Details RFC 9457 (`application/problem+json`).
 */
export class ProblemaException extends HttpException {
  readonly codigo: CodigoErro;
  readonly title: string;
  readonly detail: string;
  readonly erros: ErroCampo[];
  readonly extensoes?: Record<string, unknown>;

  constructor(opcoes: ProblemaExceptionOpcoes) {
    super(
      {
        codigo: opcoes.codigo,
        title: opcoes.title,
        detail: opcoes.detail,
        erros: opcoes.erros ?? [],
        ...(opcoes.extensoes ? { extensoes: opcoes.extensoes } : {}),
      },
      opcoes.status,
    );
    this.codigo = opcoes.codigo;
    this.title = opcoes.title;
    this.detail = opcoes.detail;
    this.erros = opcoes.erros ?? [];
    this.extensoes = opcoes.extensoes;
  }
}
