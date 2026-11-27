import { type INestApplication, RequestMethod } from '@nestjs/common';
import type { Express } from 'express';
import helmet from 'helmet';
import { AppLoggerService } from './common/logger/app-logger.service.js';

/**
 * Aplica a configuração HTTP padrão da API (compartilhada entre `main.ts` e
 * testes ponta a ponta):
 * - logger JSON estruturado (`AppLoggerService`);
 * - cabeçalhos de segurança via `helmet` e remoção de `X-Powered-By`;
 * - sem CORS (`ADR-0002`, `RNF-SEG-19`);
 * - prefixo global `/v1` excluindo apenas `GET /saude` (rota técnica fora do
 *   prefixo de negócio, preservando `RNF-MAN-01` sobre `/v1`).
 */
export function configurarAplicacao(app: INestApplication): void {
  const logger = app.get(AppLoggerService);
  app.useLogger(logger);

  const instanciaHttp = app.getHttpAdapter().getInstance() as Express;
  instanciaHttp.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: false,
    }),
  );

  app.setGlobalPrefix('v1', {
    exclude: [{ path: 'saude', method: RequestMethod.GET }],
  });

  app.enableShutdownHooks();
}
