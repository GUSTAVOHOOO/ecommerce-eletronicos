import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DataSourceOptions } from 'typeorm';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import type { ApiEnv } from '../config/env.js';

const diretorioAtual = dirname(fileURLToPath(import.meta.url));

/**
 * Opções de runtime da API NestJS: usa EXCLUSIVAMENTE `DATABASE_URL_API`
 * (papel `ecommerce_app`, somente DML — D-70, RNF-SEG-21), com
 * `synchronize: false` e `migrationsRun: false` (ADR-0011).
 */
export function criarOpcoesTypeOrmRuntime(env: Pick<ApiEnv, 'DATABASE_URL_API' | 'NODE_ENV'>): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    url: env.DATABASE_URL_API,
    synchronize: false,
    migrationsRun: false,
    autoLoadEntities: true,
    // O logger padrão do TypeORM inclui parâmetros da consulta, inclusive hashes de senha.
    logging: false,
    // JIT desligado em toda conexão do pool: na busca de catálogo a compilação custava mais que a consulta (D-69).
    extra: { options: '-c jit=off' },
  };
}

/**
 * Opções do DataSource de migrações CLI: usa EXCLUSIVAMENTE `DATABASE_URL_MIGRATIONS`
 * (papel `ecommerce_owner`, dono do esquema — D-70, ADR-0011), com
 * `synchronize: false` e `migrationsRun: false`.
 */
export function criarOpcoesTypeOrmMigracoes(databaseUrlMigrations: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrlMigrations,
    synchronize: false,
    migrationsRun: false,
    migrationsTableName: 'typeorm_migrations',
    migrations: [join(diretorioAtual, 'migrations', '*{.ts,.js}')],
    entities: [],
  };
}
