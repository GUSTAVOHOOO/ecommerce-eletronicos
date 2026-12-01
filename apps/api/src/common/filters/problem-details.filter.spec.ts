import { describe, expect, it, jest } from '@jest/globals';
import {
  type ArgumentsHost,
  BadRequestException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { QueryFailedError } from 'typeorm';
import type { ApiEnv } from '../../config/env.js';
import { ProblemaException } from '../errors/problema.exception.js';
import type { AppLoggerService } from '../logger/app-logger.service.js';
import { HEADER_CORRELATION_ID } from '../middleware/correlation-id.middleware.js';
import { construirTypeUri, ProblemDetailsExceptionFilter } from './problem-details.filter.js';

interface MockResponse {
  status: jest.Mock;
  json: jest.Mock;
  setHeader: jest.Mock;
}

function criarHostMock(opcoes: {
  method?: string;
  url?: string;
  correlationId?: string;
} = {}): { host: ArgumentsHost; response: MockResponse } {
  const response: MockResponse = {
    setHeader: jest.fn(),
    status: jest.fn(),
    json: jest.fn(),
  };
  response.status.mockReturnValue(response);

  const request = {
    method: opcoes.method ?? 'GET',
    originalUrl: opcoes.url ?? '/v1/produtos/inexistente',
    url: opcoes.url ?? '/v1/produtos/inexistente',
    correlationId: opcoes.correlationId ?? '550e8400-e29b-41d4-a716-446655440000',
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, response };
}

function criarFiltro(nodeEnv: 'development' | 'test' | 'production' = 'test') {
  const logger = {
    registrar: jest.fn(),
  } as unknown as AppLoggerService;

  const configService = {
    get: jest.fn().mockReturnValue(nodeEnv),
  } as unknown as ConfigService<ApiEnv, true>;

  return {
    filtro: new ProblemDetailsExceptionFilter(logger, configService),
    logger,
  };
}

describe('ProblemDetailsExceptionFilter (RFC 9457)', () => {
  it('traduz ProblemaException com erros por campo e extensões em application/problem+json', () => {
    const { filtro } = criarFiltro('test');
    const correlationId = '11111111-2222-4333-8444-555555555555';
    const { host, response } = criarHostMock({
      method: 'POST',
      url: '/v1/pedidos',
      correlationId,
    });

    const excecao = new ProblemaException({
      status: HttpStatus.BAD_REQUEST,
      codigo: 'VALIDACAO_ENTRADA',
      title: 'Dados de entrada inválidos',
      detail: 'Verifique os campos informados.',
      erros: [
        {
          campo: 'itens.0.quantidade',
          ponteiro: '/itens/0/quantidade',
          mensagem: 'A quantidade deve ser maior que zero.',
        },
      ],
    });

    filtro.catch(excecao, host);

    expect(response.setHeader).toHaveBeenCalledWith(HEADER_CORRELATION_ID, correlationId);
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/problem+json; charset=utf-8',
    );
    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith({
      type: construirTypeUri('VALIDACAO_ENTRADA'),
      title: 'Dados de entrada inválidos',
      status: 400,
      detail: 'Verifique os campos informados.',
      instance: '/v1/pedidos',
      correlationId,
      codigo: 'VALIDACAO_ENTRADA',
      erros: [
        {
          campo: 'itens.0.quantidade',
          ponteiro: '/itens/0/quantidade',
          mensagem: 'A quantidade deve ser maior que zero.',
        },
      ],
    });
  });

  it('traduz NotFoundException padrão do NestJS para RECURSO_NAO_ENCONTRADO', () => {
    const { filtro } = criarFiltro('test');
    const { host, response } = criarHostMock({ url: '/v1/desconhecida' });

    filtro.catch(new NotFoundException('Rota não encontrada'), host);

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 404,
        codigo: 'RECURSO_NAO_ENCONTRADO',
        title: 'Recurso não encontrado',
        instance: '/v1/desconhecida',
        erros: [],
      }),
    );
  });

  it('traduz BadRequestException com lista de mensagens em erros[]', () => {
    const { filtro } = criarFiltro('test');
    const { host, response } = criarHostMock();

    filtro.catch(new BadRequestException(['campo extra não permitido']), host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 400,
        codigo: 'VALIDACAO_ENTRADA',
        erros: [{ campo: 'requisicao', mensagem: 'campo extra não permitido' }],
      }),
    );
  });

  it('oculta stack e detalhes internos em erro inesperado (RNF-SEG-24)', () => {
    const { filtro, logger } = criarFiltro('production');
    const { host, response } = criarHostMock();

    filtro.catch(new Error('ERROR: relation "usuarios" does not exist'), host);

    expect(response.status).toHaveBeenCalledWith(500);
    const corpo = response.json.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(corpo).toEqual(
      expect.objectContaining({
        status: 500,
        codigo: 'ERRO_INTERNO',
        title: 'Erro interno do servidor',
        detail: 'Ocorreu um erro interno ao processar a requisição.',
        erros: [],
      }),
    );
    expect(JSON.stringify(corpo)).not.toContain('relation "usuarios"');
    expect(logger.registrar).toHaveBeenCalledWith(
      'error',
      expect.any(String),
      expect.objectContaining({ status: 500 }),
    );
  });

  describe('mascaramento de 5xx em produção', () => {
    it.each([
      ['GATEWAY_PAGAMENTO_INDISPONIVEL', 'Gateway de pagamento indisponível', 'Tente novamente com a mesma Idempotency-Key.'],
      ['SERVICO_CEP_INDISPONIVEL', 'Serviço de CEP indisponível', 'Preencha o endereço manualmente.'],
    ] as const)('deixa passar o 503 de domínio %s', (codigo, title, detail) => {
      const { filtro } = criarFiltro('production');
      const { host, response } = criarHostMock();

      filtro.catch(
        new ProblemaException({ status: HttpStatus.SERVICE_UNAVAILABLE, codigo, title, detail }),
        host,
      );

      expect(response.status).toHaveBeenCalledWith(503);
      expect(response.json).toHaveBeenCalledWith(
        expect.objectContaining({ status: 503, codigo, title, detail }),
      );
    });

    it('mascara ProblemaException 500 como ERRO_INTERNO', () => {
      const { filtro } = criarFiltro('production');
      const { host, response } = criarHostMock();

      filtro.catch(
        new ProblemaException({
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          codigo: 'ERRO_INTERNO',
          title: 'Falha com SQL',
          detail: 'SELECT * FROM usuarios',
        }),
        host,
      );

      expect(response.status).toHaveBeenCalledWith(500);
      const corpo = response.json.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(corpo).toEqual(expect.objectContaining({ codigo: 'ERRO_INTERNO', status: 500 }));
      expect(JSON.stringify(corpo)).not.toContain('SELECT');
    });

    it('mascara ProblemaException 503 com código fora da lista', () => {
      const { filtro } = criarFiltro('production');
      const { host, response } = criarHostMock();

      filtro.catch(
        new ProblemaException({
          status: HttpStatus.SERVICE_UNAVAILABLE,
          codigo: 'ERRO_INTERNO',
          title: 'Detalhe interno',
          detail: 'conexão com 10.0.0.5 recusada',
        }),
        host,
      );

      expect(response.status).toHaveBeenCalledWith(500);
      const corpo = response.json.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(corpo).toEqual(expect.objectContaining({ codigo: 'ERRO_INTERNO', status: 500 }));
      expect(JSON.stringify(corpo)).not.toContain('10.0.0.5');
    });

    it('mantém erro não tratado como 500 ERRO_INTERNO sem detalhes', () => {
      const { filtro } = criarFiltro('production');
      const { host, response } = criarHostMock();

      filtro.catch(new Error('falha secreta'), host);

      expect(response.status).toHaveBeenCalledWith(500);
      const corpo = response.json.mock.calls[0]?.[0] as Record<string, unknown>;
      expect(corpo).toEqual(expect.objectContaining({ codigo: 'ERRO_INTERNO', erros: [] }));
      expect(JSON.stringify(corpo)).not.toContain('secreta');
    });
  });

  it('registra apenas o código de falha do PostgreSQL, sem a consulta nem seus parâmetros', () => {
    const { filtro, logger } = criarFiltro();
    const { host, response } = criarHostMock({ url: '/v1/auth/cadastro' });
    const driverError = Object.assign(new Error('erro de persistência com dado sensível'), {
      code: '23514',
    });

    filtro.catch(new QueryFailedError('INSERT INTO usuarios VALUES ($1)', ['hash-teste'], driverError), host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(logger.registrar).toHaveBeenCalledWith(
      'error',
      expect.any(String),
      expect.objectContaining({ erro: { nome: 'QueryFailedError', codigo: '23514' } }),
    );
  });
});
