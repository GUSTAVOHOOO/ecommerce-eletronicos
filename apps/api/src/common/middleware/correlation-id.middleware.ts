import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { correlationIdStorage } from '../context/correlation-id.context.js';
import { AppLoggerService } from '../logger/app-logger.service.js';

export const HEADER_CORRELATION_ID = 'X-Correlation-Id';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RequestComCorrelationId extends Request {
  correlationId?: string;
}

export function resolverCorrelationId(cabecalho: string | string[] | undefined): string {
  const candidato = Array.isArray(cabecalho) ? cabecalho[0] : cabecalho;
  if (typeof candidato === 'string') {
    const limpo = candidato.trim();
    if (UUID_REGEX.test(limpo)) {
      return limpo;
    }
  }
  return randomUUID();
}

@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  constructor(@Inject(AppLoggerService) private readonly logger: AppLoggerService) {}

  use(req: RequestComCorrelationId, res: Response, next: NextFunction): void {
    const correlationId = resolverCorrelationId(req.headers['x-correlation-id']);
    const inicioMs = Date.now();

    req.correlationId = correlationId;
    res.setHeader(HEADER_CORRELATION_ID, correlationId);

    res.on('finish', () => {
      const duracaoMs = Date.now() - inicioMs;
      const caminhoSemQuery = (req.originalUrl || req.url).split('?')[0] ?? '/';

      correlationIdStorage.run({ correlationId }, () => {
        this.logger.registrar('info', 'Requisição HTTP concluída', {
          correlationId,
          metodo: req.method,
          caminho: caminhoSemQuery,
          status: res.statusCode,
          duracaoMs,
        });
      });
    });

    correlationIdStorage.run({ correlationId }, () => {
      next();
    });
  }
}
