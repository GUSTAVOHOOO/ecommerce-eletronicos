import { type INestApplication, RequestMethod } from '@nestjs/common';
import type { ExpressAdapter } from '@nestjs/platform-express';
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

  const adaptador = app.getHttpAdapter() as unknown as ExpressAdapter;
  const instanciaHttp = adaptador.getInstance<Express>();
  instanciaHttp.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: false,
    }),
  );
  // Parser JSON com req.rawBody mesmo se o app foi criado sem { rawBody: true } (e2e):
  // o HMAC do webhook é sobre os bytes brutos (ADR-0008, RNF-SEG-16). O Nest não
  // registra um segundo jsonParser no init. Depois do helmet: 400/413 mantêm os cabeçalhos.
  adaptador.useBodyParser('json', true);

  app.setGlobalPrefix('v1', {
    exclude: [{ path: 'saude', method: RequestMethod.GET }],
  });

  app.enableShutdownHooks();
}
