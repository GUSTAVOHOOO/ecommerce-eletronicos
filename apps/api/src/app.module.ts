import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppCoreModule } from './app-core.module.js';
import { AcessoGuard } from './common/auth/acesso.guard.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogoModule } from './modules/catalogo/catalogo.module.js';
import { ContaModule } from './modules/conta/conta.module.js';

/**
 * Módulo raiz da API em execução normal (conecta ao PostgreSQL 18 via
 * `DATABASE_URL_API` com o papel `ecommerce_app` e `synchronize: false`).
 */
@Module({
  imports: [AppCoreModule, DatabaseModule, AuthModule, CatalogoModule, ContaModule],
  providers: [{ provide: APP_GUARD, useClass: AcessoGuard }],
})
export class AppModule {}
