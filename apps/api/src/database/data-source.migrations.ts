import { config as carregarDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { criarOpcoesTypeOrmMigracoes } from './typeorm-options.js';

carregarDotenv({ path: resolve(process.cwd(), '.env') });

const databaseUrlMigrations = process.env.DATABASE_URL_MIGRATIONS;

if (
  !databaseUrlMigrations ||
  (!databaseUrlMigrations.startsWith('postgresql://') &&
    !databaseUrlMigrations.startsWith('postgres://'))
) {
  console.error(
    JSON.stringify({
      nivel: 'fatal',
      evento: 'ENV_INVALIDO',
      app: 'api-migrations',
      variaveis: [
        {
          variavel: 'DATABASE_URL_MIGRATIONS',
          motivo:
            'DATABASE_URL_MIGRATIONS é obrigatória para executar migrações como ecommerce_owner (D-70, ADR-0011).',
        },
      ],
    }),
  );
  process.exit(1);
}

const dataSourceMigracoes = new DataSource(
  criarOpcoesTypeOrmMigracoes(databaseUrlMigrations),
);

export default dataSourceMigracoes;
