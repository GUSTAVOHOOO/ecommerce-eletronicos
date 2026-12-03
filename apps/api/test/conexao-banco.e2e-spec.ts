/**
 * Gate de desempenho do Marco 4 (DS1, RNF-DES-02, D-69): a API conecta ao PostgreSQL com o JIT desligado.
 * No banco de carga (postgres:18-alpine) o JIT gastava ~615 ms compilando a busca de catálogo, que
 * executava em ~28 ms. `SHOW jit` mostra o parâmetro da sessão, então responde `off` também num servidor
 * sem JIT disponível (o PostgreSQL nativo dos e2e no Windows).
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

executar('Conexão da API com o PostgreSQL (PostgreSQL)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    await app.init();
  }, 30_000);

  afterAll(async () => {
    await app?.close();
  }, 30_000);

  it('as conexões do pool da API têm jit = off', async () => {
    const banco = app!.get(DataSource);
    // Consultas simultâneas pegam conexões diferentes do pool.
    const respostas = (await Promise.all([1, 2, 3].map(() => banco.query('SHOW jit')))) as Array<
      Array<{ jit: string }>
    >;

    expect(respostas.map(([linha]) => linha?.jit)).toEqual(['off', 'off', 'off']);
  });
});
