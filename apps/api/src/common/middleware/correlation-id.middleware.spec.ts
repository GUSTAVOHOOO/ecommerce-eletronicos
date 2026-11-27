import { describe, expect, it, jest } from '@jest/globals';
import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { obterCorrelationIdAtual } from '../context/correlation-id.context.js';
import type { AppLoggerService } from '../logger/app-logger.service.js';
import {
  CorrelationIdMiddleware,
  HEADER_CORRELATION_ID,
  type RequestComCorrelationId,
  resolverCorrelationId,
} from './correlation-id.middleware.js';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('CorrelationIdMiddleware', () => {
  function criarLoggerMock() {
    return {
      registrar: jest.fn(),
    } as unknown as AppLoggerService;
  }

  it('preserva X-Correlation-Id válido enviado pelo BFF e propaga no AsyncLocalStorage', () => {
    const logger = criarLoggerMock();
    const middleware = new CorrelationIdMiddleware(logger);
    const idRecebido = '550e8400-e29b-41d4-a716-446655440000';

    const req = {
      method: 'GET',
      originalUrl: '/saude?token=nao_logar',
      url: '/saude?token=nao_logar',
      headers: { 'x-correlation-id': idRecebido },
    } as unknown as RequestComCorrelationId;

    const emissor = new EventEmitter();
    const res = Object.assign(emissor, {
      statusCode: 200,
      setHeader: jest.fn(),
    }) as unknown as Response;

    let idNoContexto: string | undefined;
    middleware.use(req, res, () => {
      idNoContexto = obterCorrelationIdAtual();
    });

    expect(req.correlationId).toBe(idRecebido);
    expect(idNoContexto).toBe(idRecebido);
    expect(res.setHeader).toHaveBeenCalledWith(HEADER_CORRELATION_ID, idRecebido);

    emissor.emit('finish');

    expect(logger.registrar).toHaveBeenCalledWith(
      'info',
      'Requisição HTTP concluída',
      expect.objectContaining({
        correlationId: idRecebido,
        metodo: 'GET',
        caminho: '/saude',
        status: 200,
      }),
    );
  });

  it('gera UUID v4 quando X-Correlation-Id está ausente ou inválido', () => {
    const logger = criarLoggerMock();
    const middleware = new CorrelationIdMiddleware(logger);

    const req = {
      method: 'POST',
      originalUrl: '/v1/auth/login',
      url: '/v1/auth/login',
      headers: { 'x-correlation-id': 'valor-invalido-nao-uuid' },
    } as unknown as RequestComCorrelationId;

    const emissor = new EventEmitter();
    const res = Object.assign(emissor, {
      statusCode: 401,
      setHeader: jest.fn(),
    }) as unknown as Response;

    const next = jest.fn();
    middleware.use(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(req.correlationId).toBeDefined();
    expect(req.correlationId).toMatch(UUID_V4_REGEX);
    expect(res.setHeader).toHaveBeenCalledWith(HEADER_CORRELATION_ID, req.correlationId ?? '');
  });

  it('resolverCorrelationId aceita UUID válido e substitui ausente por novo UUID v4', () => {
    const valido = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
    expect(resolverCorrelationId(valido)).toBe(valido);
    expect(resolverCorrelationId(undefined)).toMatch(UUID_V4_REGEX);
  });
});
