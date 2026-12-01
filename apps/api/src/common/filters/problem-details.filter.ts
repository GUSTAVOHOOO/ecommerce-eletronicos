import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import {
  type CodigoErro,
  type ErroCampo,
  type ProblemaContrato,
  ProblemaException,
} from '../errors/problema.exception.js';
import { obterCorrelationIdAtual } from '../context/correlation-id.context.js';
import { AppLoggerService } from '../logger/app-logger.service.js';
import { HEADER_CORRELATION_ID, type RequestComCorrelationId } from '../middleware/correlation-id.middleware.js';

const BASE_URI_PROBLEMA = 'https://api.loja-eletronicos.local/erros';

const TITULOS_PADRAO_POR_STATUS: Record<number, { codigo: CodigoErro; title: string; detail: string }> = {
  [HttpStatus.BAD_REQUEST]: {
    codigo: 'VALIDACAO_ENTRADA',
    title: 'Dados de entrada inválidos',
    detail: 'A requisição contém dados inválidos ou malformados.',
  },
  [HttpStatus.UNAUTHORIZED]: {
    codigo: 'NAO_AUTENTICADO',
    title: 'Não autenticado',
    detail: 'É necessário autenticar-se para acessar este recurso.',
  },
  [HttpStatus.FORBIDDEN]: {
    codigo: 'ACESSO_NEGADO',
    title: 'Acesso negado',
    detail: 'Você não possui permissão para realizar esta operação.',
  },
  [HttpStatus.NOT_FOUND]: {
    codigo: 'RECURSO_NAO_ENCONTRADO',
    title: 'Recurso não encontrado',
    detail: 'O recurso solicitado não foi encontrado.',
  },
  [HttpStatus.PAYLOAD_TOO_LARGE]: {
    codigo: 'ARQUIVO_MUITO_GRANDE',
    title: 'Arquivo muito grande',
    detail: 'O tamanho do conteúdo enviado excede o limite permitido.',
  },
  [HttpStatus.TOO_MANY_REQUESTS]: {
    codigo: 'LIMITE_REQUISICOES_EXCEDIDO',
    title: 'Limite de requisições excedido',
    detail: 'Muitas tentativas em curto intervalo. Aguarde antes de tentar novamente.',
  },
};

/**
 * 503 deliberados do contrato que o cliente precisa enxergar em produção
 * (TC-PAG-04/ADR-0007: repetir com a mesma Idempotency-Key; D-24: CEP manual).
 * Todo outro 5xx segue mascarado como ERRO_INTERNO (RNF-COM-02, RNF-SEG-24).
 */
const CODIGOS_5XX_DE_DOMINIO: readonly CodigoErro[] = [
  'SERVICO_CEP_INDISPONIVEL',
  'GATEWAY_PAGAMENTO_INDISPONIVEL',
];

export function construirTypeUri(codigo: CodigoErro): string {
  const slug = codigo.toLowerCase().replace(/_/g, '-');
  return `${BASE_URI_PROBLEMA}/${slug}`;
}

@Catch()
@Injectable()
export class ProblemDetailsExceptionFilter implements ExceptionFilter {
  constructor(
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Inject(ConfigService) private readonly configService: ConfigService<ApiEnv, true>,
  ) {}

  catch(excecao: unknown, host: ArgumentsHost): void {
    const contextoHttp = host.switchToHttp();
    const request = contextoHttp.getRequest<Request & RequestComCorrelationId>();
    const response = contextoHttp.getResponse<Response>();

    const correlationId =
      request.correlationId ?? obterCorrelationIdAtual() ?? randomUUID();
    const instance = request.originalUrl || request.url || '/';

    const problema = this.traduzirExcecao(excecao, instance, correlationId);

    if (problema.status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.registrar('error', 'Erro interno não tratado na requisição HTTP', {
        correlationId,
        metodo: request.method,
        caminho: instance,
        status: problema.status,
        erro: excecao instanceof QueryFailedError
          ? { nome: excecao.name, codigo: (excecao.driverError as { code?: string }).code }
          : excecao instanceof Error ? excecao : { valor: String(excecao) },
      });
    } else {
      this.logger.registrar('warn', 'Exceção HTTP tratada', {
        correlationId,
        metodo: request.method,
        caminho: instance,
        status: problema.status,
        codigo: problema.codigo,
      });
    }

    response.setHeader(HEADER_CORRELATION_ID, correlationId);
    response.setHeader('Content-Type', 'application/problem+json; charset=utf-8');
    response.status(problema.status).json(problema);
  }

  private traduzirExcecao(
    excecao: unknown,
    instance: string,
    correlationId: string,
  ): ProblemaContrato & Record<string, unknown> {
    if (excecao instanceof ProblemaException) {
      const status = excecao.getStatus();
      const emProducao = this.configService.get('NODE_ENV', { infer: true }) === 'production';

      if (
        status >= HttpStatus.INTERNAL_SERVER_ERROR &&
        emProducao &&
        !(status === HttpStatus.SERVICE_UNAVAILABLE && CODIGOS_5XX_DE_DOMINIO.includes(excecao.codigo))
      ) {
        return this.criarErroInterno(instance, correlationId);
      }

      return {
        type: construirTypeUri(excecao.codigo),
        title: excecao.title,
        status,
        detail: excecao.detail,
        instance,
        correlationId,
        codigo: excecao.codigo,
        erros: excecao.erros,
        ...(excecao.extensoes ?? {}),
      };
    }

    if (excecao instanceof HttpException) {
      const status = excecao.getStatus();
      if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
        return this.criarErroInterno(instance, correlationId);
      }

      const padrao = TITULOS_PADRAO_POR_STATUS[status] ?? {
        codigo: 'VALIDACAO_ENTRADA' as CodigoErro,
        title: 'Requisição inválida',
        detail: 'Não foi possível processar a requisição.',
      };

      const resposta = excecao.getResponse();
      const { detail, erros } = this.extrairDetalhesHttpException(resposta, padrao.detail);

      return {
        type: construirTypeUri(padrao.codigo),
        title: padrao.title,
        status,
        detail,
        instance,
        correlationId,
        codigo: padrao.codigo,
        erros,
      };
    }

    return this.criarErroInterno(instance, correlationId);
  }

  private extrairDetalhesHttpException(
    resposta: string | object,
    detailPadrao: string,
  ): { detail: string; erros: ErroCampo[] } {
    if (typeof resposta === 'string' && resposta.trim().length > 0) {
      return { detail: resposta, erros: [] };
    }

    if (resposta && typeof resposta === 'object') {
      const corpo = resposta as { message?: string | string[]; detail?: string };
      if (Array.isArray(corpo.message)) {
        return {
          detail: detailPadrao,
          erros: corpo.message.map((mensagem) => ({
            campo: 'requisicao',
            mensagem,
          })),
        };
      }
      if (typeof corpo.detail === 'string' && corpo.detail.trim().length > 0) {
        return { detail: corpo.detail, erros: [] };
      }
      if (typeof corpo.message === 'string' && corpo.message.trim().length > 0) {
        return { detail: corpo.message, erros: [] };
      }
    }

    return { detail: detailPadrao, erros: [] };
  }

  private criarErroInterno(
    instance: string,
    correlationId: string,
  ): ProblemaContrato {
    return {
      type: construirTypeUri('ERRO_INTERNO'),
      title: 'Erro interno do servidor',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      detail: 'Ocorreu um erro interno ao processar a requisição.',
      instance,
      correlationId,
      codigo: 'ERRO_INTERNO',
      erros: [],
    };
  }
}
