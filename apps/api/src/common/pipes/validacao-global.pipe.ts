import { HttpStatus, ValidationPipe, type ValidationError } from '@nestjs/common';
import { type ErroCampo, ProblemaException } from '../errors/problema.exception.js';

function escaparSegmentoJsonPointer(segmento: string): string {
  return segmento.replace(/~/g, '~0').replace(/\//g, '~1');
}

export function mapearValidationErrors(
  erros: ValidationError[],
  caminhoPai: string[] = [],
): ErroCampo[] {
  const resultado: ErroCampo[] = [];

  for (const erro of erros) {
    const caminhoAtual = [...caminhoPai, erro.property];
    const ponteiro = `/${caminhoAtual.map(escaparSegmentoJsonPointer).join('/')}`;
    const campo = caminhoAtual.join('.');

    if (erro.constraints) {
      for (const mensagem of Object.values(erro.constraints)) {
        resultado.push({ campo, ponteiro, mensagem });
      }
    }

    if (erro.children && erro.children.length > 0) {
      resultado.push(...mapearValidationErrors(erro.children, caminhoAtual));
    }
  }

  return resultado;
}

export function criarValidationPipeGlobal(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    stopAtFirstError: false,
    exceptionFactory: (erros: ValidationError[]) => {
      const errosMapeados = mapearValidationErrors(erros);
      return new ProblemaException({
        status: HttpStatus.BAD_REQUEST,
        codigo: 'VALIDACAO_ENTRADA',
        title: 'Dados de entrada inválidos',
        detail: 'Verifique os campos informados e corrija os erros apontados.',
        erros: errosMapeados,
      });
    },
  });
}
