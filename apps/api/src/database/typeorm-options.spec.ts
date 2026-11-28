import { describe, expect, it } from '@jest/globals';
import {
  criarOpcoesTypeOrmMigracoes,
  criarOpcoesTypeOrmRuntime,
} from './typeorm-options.js';

describe('Configuração TypeORM (ADR-0011, D-70)', () => {
  it('usa DATABASE_URL_API em runtime com synchronize=false e migrationsRun=false', () => {
    const urlApi = 'postgresql://ecommerce_app:senha@localhost:5432/ecommerce';
    const opcoes = criarOpcoesTypeOrmRuntime({
      DATABASE_URL_API: urlApi,
      NODE_ENV: 'development',
    });

    expect(opcoes).toEqual(
      expect.objectContaining({
        type: 'postgres',
        url: urlApi,
        synchronize: false,
        migrationsRun: false,
        autoLoadEntities: true,
        logging: false,
      }),
    );
  });

  it('usa DATABASE_URL_MIGRATIONS nas migrações com synchronize=false e migrationsRun=false', () => {
    const urlOwner = 'postgresql://ecommerce_owner:senha@localhost:5432/ecommerce';
    const opcoes = criarOpcoesTypeOrmMigracoes(urlOwner);

    expect(opcoes).toEqual(
      expect.objectContaining({
        type: 'postgres',
        url: urlOwner,
        synchronize: false,
        migrationsRun: false,
        migrationsTableName: 'typeorm_migrations',
      }),
    );
  });
});
