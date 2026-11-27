import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { validarEnvApi } from './config/env.js';
import { ProblemDetailsExceptionFilter } from './common/filters/problem-details.filter.js';
import { AppLoggerService } from './common/logger/app-logger.service.js';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware.js';
import { criarValidationPipeGlobal } from './common/pipes/validacao-global.pipe.js';
import { SaudeController } from './health/saude.controller.js';
import { AdministracaoModule } from './modules/administracao/administracao.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CarrinhoModule } from './modules/carrinho/carrinho.module.js';
import { CatalogoModule } from './modules/catalogo/catalogo.module.js';
import { ContaModule } from './modules/conta/conta.module.js';
import { IntegracoesModule } from './modules/integracoes/integracoes.module.js';
import { LogisticaModule } from './modules/logistica/logistica.module.js';
import { NotificacoesModule } from './modules/notificacoes/notificacoes.module.js';
import { PagamentosModule } from './modules/pagamentos/pagamentos.module.js';
import { PedidosModule } from './modules/pedidos/pedidos.module.js';

/**
 * Núcleo da aplicação sem conexão obrigatória ao banco de dados, permitindo
 * reutilização integral da esteira HTTP (Config, Logger, CorrelationId,
 * ValidationPipe, Problem Details, healthcheck e os 10 módulos D-68) em testes
 * e2e leves sem PostgreSQL.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validarEnvApi,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    AuthModule,
    ContaModule,
    CatalogoModule,
    CarrinhoModule,
    PedidosModule,
    PagamentosModule,
    LogisticaModule,
    NotificacoesModule,
    AdministracaoModule,
    IntegracoesModule,
  ],
  controllers: [SaudeController],
  providers: [
    AppLoggerService,
    {
      provide: APP_PIPE,
      useFactory: criarValidationPipeGlobal,
    },
    {
      provide: APP_FILTER,
      useClass: ProblemDetailsExceptionFilter,
    },
  ],
  exports: [AppLoggerService],
})
export class AppCoreModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CorrelationIdMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
