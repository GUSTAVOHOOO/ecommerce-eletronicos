import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';

// Este teste altera apenas seus próprios registros e exige um banco isolado já migrado.
const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;
executar('Sessão de autenticação (PostgreSQL)', () => {
  let app: INestApplication;
  let owner: DataSource;
  const email = `auth-${randomUUID()}@example.com`;
  const emailInexistente = `ausente-${randomUUID()}@example.com`;
  const senha = 'senha temporária segura';
  let usuarioId: string;
  const post = (rota: string) => request(app.getHttpServer()).post(`/v1/auth/${rota}`);

  beforeAll(async () => {
    owner = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await owner.initialize();
    const senhaHash = await argon2.hash(senha.normalize('NFC'), {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    const [usuario] = (await owner.query(
      "INSERT INTO usuarios (papel, nome, email, senha_hash, troca_senha_obrigatoria) VALUES ('ADMINISTRADOR', 'Teste de sessão', $1, $2, true) RETURNING id",
      [email, senhaHash],
    )) as { id: string }[];
    usuarioId = usuario!.id;
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    await app.init();
  }, 15_000);
  afterAll(async () => {
    if (app) await app.close();
    if (owner?.isInitialized) {
      await owner.query('UPDATE tokens_renovacao SET substituido_por_id = NULL WHERE usuario_id = $1', [
        usuarioId,
      ]);
      await owner.query('DELETE FROM tokens_renovacao WHERE usuario_id = $1', [usuarioId]);
      await owner.query('DELETE FROM tentativas_login WHERE email IN ($1, $2)', [
        email,
        emailInexistente,
      ]);
      await owner.query('DELETE FROM usuarios WHERE id = $1', [usuarioId]);
      await owner.destroy();
    }
  });

  it('rejeita corpos incompletos e propriedades adicionais', async () => {
    await post('login').send({ email, senha, papel: 'ADMINISTRADOR' }).expect(400);
    await post('login').send({ email }).expect(400);
    await post('renovacao').send({ refreshToken: 123 }).expect(400);
    await post('logout').send({}).expect(401);
    const autenticada = await post('login').send({ email, senha }).expect(200);
    await post('logout')
      .set('Authorization', `Bearer ${autenticada.body.accessToken}`)
      .send({})
      .expect(400);
  });

  it('limita falhas concorrentes inclusive para e-mail inexistente', async () => {
    const respostas = await Promise.all(
      Array.from({ length: 6 }, () =>
        post('login').send({ email: emailInexistente, senha: 'incorreta' }),
      ),
    );
    expect(respostas.map((r) => r.status).sort()).toEqual([401, 401, 401, 401, 401, 429]);
    expect(respostas.find((r) => r.status === 429)?.body.codigo).toBe('LOGIN_BLOQUEADO');
  });

  it('renova concorrentemente, revoga por reuso e valida posse no logout', async () => {
    const incorreta = await post('login').send({ email, senha: 'senha incorreta' }).expect(401);
    expect(incorreta.body.codigo).toBe('CREDENCIAIS_INVALIDAS');
    const acesso = await post('login')
      .send({ email: email.toUpperCase(), senha: senha.normalize('NFD') })
      .expect(200);
    expect(acesso.body.usuario).toEqual(
      expect.objectContaining({ id: usuarioId, papel: 'ADMINISTRADOR', trocaSenhaObrigatoria: true }),
    );
    const [r1, r2] = await Promise.all([
      post('renovacao').send({ refreshToken: acesso.body.refreshToken }),
      post('renovacao').send({ refreshToken: acesso.body.refreshToken }),
    ]);
    expect(r1!.status).toBe(200);
    expect(r2!.status).toBe(200);
    expect(r1!.body.accessToken).not.toBe(acesso.body.accessToken);
    expect(r1!.body).toEqual(r2!.body);
    const outra = await post('login').send({ email, senha }).expect(200);
    await post('logout')
      .set('Authorization', `Bearer ${r1!.body.accessToken}`)
      .send({ refreshToken: outra.body.refreshToken })
      .expect(401);
    await owner.query(
      "UPDATE tokens_renovacao SET usado_em = clock_timestamp() - interval '11 seconds' WHERE token_hash = decode($1, 'hex')",
      [
        (await import('node:crypto'))
          .createHash('sha256')
          .update(acesso.body.refreshToken)
          .digest('hex'),
      ],
    );
    const reuso = await post('renovacao').send({ refreshToken: acesso.body.refreshToken }).expect(401);
    expect(reuso.body.codigo).toBe('SESSAO_REVOGADA');
    await post('logout')
      .set('Authorization', `Bearer ${r1!.body.accessToken}`)
      .send({ refreshToken: r1!.body.refreshToken })
      .expect(401);
    await post('logout')
      .set('Authorization', `Bearer ${outra.body.accessToken}`)
      .send({ refreshToken: outra.body.refreshToken })
      .expect(204);
    await post('renovacao').send({ refreshToken: outra.body.refreshToken }).expect(401);
    const invalido = await post('renovacao')
      .send({ refreshToken: 'token-desconhecido-123456' })
      .expect(401);
    expect(invalido.body.codigo).toBe('TOKEN_RENOVACAO_INVALIDO');
  });
});
