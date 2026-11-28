import { Module } from '@nestjs/common';
import { AppCoreModule } from './app-core.module.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CatalogoModule } from './modules/catalogo/catalogo.module.js';

/**
 * Módulo raiz da API em execução normal (conecta ao PostgreSQL 18 via
 * `DATABASE_URL_API` com o papel `ecommerce_app` e `synchronize: false`).
 */
@Module({
  imports: [AppCoreModule, DatabaseModule, AuthModule, CatalogoModule],
})
export class AppModule {}
