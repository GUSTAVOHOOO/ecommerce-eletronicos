import { Module } from '@nestjs/common';
import { ThrottlerStorageService } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppCoreModule } from './app-core.module.js';
import { LimiteGlobalService, STORAGE_LIMITE_TAXA } from './common/rate-limit/limite-global.service.js';
import { AcessoGuard } from './common/auth/acesso.guard.js';
import { AuditoriaObrigatoriaInterceptor } from './common/auditoria/auditoria-obrigatoria.interceptor.js';
import { DatabaseModule } from './database/database.module.js';
import { AdministracaoModule } from './modules/administracao/administracao.module.js';
import { AvaliacoesModule } from './modules/avaliacoes/avaliacoes.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogoModule } from './modules/catalogo/catalogo.module.js';
import { CarrinhoModule } from './modules/carrinho/carrinho.module.js';
import { ContaModule } from './modules/conta/conta.module.js';
import { LogisticaModule } from './modules/logistica/logistica.module.js';
import { ListaDesejosModule } from './modules/lista-desejos/lista-desejos.module.js';
import { NotificacoesModule } from './modules/notificacoes/notificacoes.module.js';
import { PagamentosModule } from './modules/pagamentos/pagamentos.module.js';
import { PedidosModule } from './modules/pedidos/pedidos.module.js';

/**
 * Módulo raiz da API em execução normal (conecta ao PostgreSQL 18 via
 * `DATABASE_URL_API` com o papel `ecommerce_app` e `synchronize: false`).
 */
@Module({
  imports: [
    AppCoreModule,
    DatabaseModule,
    AuthModule,
    CatalogoModule,
    ContaModule,
    CarrinhoModule,
    PedidosModule,
    LogisticaModule,
    AvaliacoesModule,
    PagamentosModule,
    ListaDesejosModule,
    NotificacoesModule,
    AdministracaoModule,
  ],
  providers: [
    ThrottlerStorageService,
    { provide: STORAGE_LIMITE_TAXA, useExisting: ThrottlerStorageService },
    { provide: 'LIMITE_GLOBAL', useClass: LimiteGlobalService },
    { provide: APP_GUARD, useClass: AcessoGuard },
    { provide: APP_INTERCEPTOR, useClass: AuditoriaObrigatoriaInterceptor },
  ],
})
export class AppModule {}
