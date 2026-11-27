import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configurarAplicacao } from './app.setup.js';
import { AppLoggerService } from './common/logger/app-logger.service.js';
import type { ApiEnv } from './config/env.js';

async function bootstrap(): Promise<void> {
  // rawBody: true é obrigatório para validação HMAC-SHA256 de webhooks (ADR-0008, RNF-SEG-16)
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });

  configurarAplicacao(app);

  const configService = app.get<ConfigService<ApiEnv, true>>(ConfigService);
  const logger = app.get(AppLoggerService);
  const porta = configService.get('PORT', { infer: true });

  await app.listen(porta);

  logger.registrar('info', 'API NestJS iniciada', {
    porta,
    ambiente: configService.get('NODE_ENV', { infer: true }),
    prefixoGlobal: '/v1',
    saude: '/saude',
  });
}

void bootstrap();
