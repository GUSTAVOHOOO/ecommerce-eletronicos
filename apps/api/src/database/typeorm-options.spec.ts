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

  it('desliga o JIT do PostgreSQL em toda conexão de runtime, e não nas migrações (RNF-DES-02, D-69)', () => {
    const runtime = criarOpcoesTypeOrmRuntime({
      DATABASE_URL_API: 'postgresql://ecommerce_app:senha@localhost:5432/ecommerce',
      NODE_ENV: 'production',
    });
    const migracoes = criarOpcoesTypeOrmMigracoes('postgresql://ecommerce_owner:senha@localhost:5432/ecommerce');

    expect(runtime.extra).toEqual({ options: '-c jit=off' });
    expect(migracoes.extra).toBeUndefined();
  });
});
