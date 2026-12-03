import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';
import { SenhaService } from '../src/modules/auth/senha.service.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;
executar('Perfil e senha (PostgreSQL)', () => {
  let app: INestApplication;
  let owner: DataSource;
  let usuarioId: string;
  let internoId: string;
  let hashInicial: string;
  let aoGerarHash: (() => Promise<void>) | undefined;
  const email = `perfil-${randomUUID()}@example.com`;
  const internoEmail = `interno-${randomUUID()}@example.com`;
  const senha = 'Senha antiga segura';
  const novaSenha = 'Senha nova segura 123';
  const token = (s: { body: { accessToken: string } }) => `Bearer ${s.body.accessToken}`;
  const login = (e: string, s: string) =>
    request(app.getHttpServer()).post('/v1/auth/login').send({ email: e, senha: s });
  beforeAll(async () => {
    owner = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await owner.initialize();
    const hash = await argon2.hash(senha.normalize('NFC'), {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    hashInicial = hash;
    const [cliente] = (await owner.query(
      "INSERT INTO usuarios (papel,nome,email,senha_hash,cpf,telefone) VALUES ('CLIENTE','Cliente teste',$1,$2,$3,'11999999999') RETURNING id",
      [email, hash, `${Date.now()}`.slice(-11)],
    )) as { id: string }[];
    const [interno] = (await owner.query(
      "INSERT INTO usuarios (papel,nome,email,senha_hash,troca_senha_obrigatoria) VALUES ('ADMINISTRADOR','Interno teste',$1,$2,true) RETURNING id",
      [internoEmail, hash],
    )) as { id: string }[];
    usuarioId = cliente!.id;
    internoId = interno!.id;
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SenhaService)
      .useValue({
        gerarHash: async (valor: string) => {
          await aoGerarHash?.();
          return argon2.hash(valor.normalize('NFC'), {
            type: argon2.argon2id,
            memoryCost: 19456,
            timeCost: 2,
            parallelism: 1,
          });
        },
      })
      .compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    await app.init();
  }, 30_000);

  beforeEach(async () => {
    aoGerarHash = undefined;
    await owner.query('UPDATE usuarios SET senha_hash = $2 WHERE id = $1', [usuarioId, hashInicial]);
    await owner.query('DELETE FROM tentativas_login WHERE email = $1', [email]);
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner?.isInitialized) {
      await owner.query(
        'UPDATE tokens_renovacao SET substituido_por_id = NULL WHERE usuario_id IN ($1,$2)',
        [usuarioId, internoId],
      );
      await owner.query('DELETE FROM tokens_renovacao WHERE usuario_id IN ($1,$2)', [
        usuarioId,
        internoId,
      ]);
      await owner.query('DELETE FROM tentativas_login WHERE email IN ($1,$2)', [email, internoEmail]);
      // O Cliente muda o consentimento e vira autor em `auditoria` (P4): fica anonimizado, não apagado.
      await removerUsuariosDeTeste(owner, [usuarioId, internoId]);
      await owner.destroy();
    }
  });

  it('valida PATCH, isola a conta e registra mudanças de consentimento', async () => {
    const sessao = await login(email, senha).expect(200);
    const auth = token(sessao);
    const rota = () => request(app.getHttpServer()).patch('/v1/conta').set('Authorization', auth);
    await rota().send({}).expect(400);
    await rota().send({ email: 'outro@example.com' }).expect(400);
    await rota().send({ cpf: '12345678901' }).expect(400);
    await rota().send({ nome: 'Novo nome', consentimentoMarketing: true }).expect(200);
    const [primeiro] = (await owner.query(
      'SELECT consentimento_marketing_em FROM usuarios WHERE id=$1',
      [usuarioId],
    )) as { consentimento_marketing_em: Date }[];
    await rota().send({ consentimentoMarketing: true }).expect(200);
    const [segundo] = (await owner.query('SELECT consentimento_marketing_em FROM usuarios WHERE id=$1', [
      usuarioId,
    ])) as { consentimento_marketing_em: Date }[];
    expect(segundo!.consentimento_marketing_em).toEqual(primeiro!.consentimento_marketing_em);
    const perfil = await request(app.getHttpServer())
      .get('/v1/conta')
      .set('Authorization', auth)
      .expect(200);
    expect(perfil.body).toEqual(
      expect.objectContaining({ id: usuarioId, nome: 'Novo nome', consentimentoMarketing: true }),
    );
  });

  it('limita senha atual e mantém somente a família atual após troca', async () => {
    const a = await login(email, senha).expect(200);
    const b = await login(email, senha).expect(200);
    const put = () => request(app.getHttpServer()).put('/v1/conta/senha').set('Authorization', token(a));
    for (let i = 0; i < 5; i++) await put().send({ senhaAtual: 'errada', novaSenha }).expect(401);
    await put().send({ senhaAtual: senha, novaSenha }).expect(429);
    await owner.query(
      "UPDATE tentativas_login SET bloqueado_ate = clock_timestamp() - interval '1 second' WHERE email = $1",
      [email],
    );
    await put().send({ senhaAtual: senha, novaSenha }).expect(204);
    await request(app.getHttpServer()).get('/v1/conta').set('Authorization', token(a)).expect(200);
    await request(app.getHttpServer()).get('/v1/conta').set('Authorization', token(b)).expect(401);
    await login(email, novaSenha).expect(200);
  });

  it('permite primeiro acesso interno e bloqueia PATCH até a troca', async () => {
    const sessao = await login(internoEmail, senha).expect(200);
    const auth = token(sessao);
    await request(app.getHttpServer()).get('/v1/conta').set('Authorization', auth).expect(200);
    await request(app.getHttpServer())
      .patch('/v1/conta')
      .set('Authorization', auth)
      .send({ nome: 'Novo nome' })
      .expect(403);
    await request(app.getHttpServer())
      .put('/v1/conta/senha')
      .set('Authorization', auth)
      .send({ novaSenha })
      .expect(204);
    await request(app.getHttpServer())
      .patch('/v1/conta')
      .set('Authorization', auth)
      .send({ consentimentoMarketing: true })
      .expect(403);
    const perfil = await request(app.getHttpServer())
      .get('/v1/conta')
      .set('Authorization', auth)
      .expect(200);
    expect(perfil.body.trocaSenhaObrigatoria).toBe(false);
  });

  it('recusa gravação quando a sessão é revogada durante o hash', async () => {
    const sessao = await login(email, senha).expect(200);
    let iniciou!: () => void;
    let liberar!: () => void;
    const iniciada = new Promise<void>((resolve) => {
      iniciou = resolve;
    });
    const espera = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    aoGerarHash = async () => {
      iniciou();
      await espera;
    };
    const troca = request(app.getHttpServer())
      .put('/v1/conta/senha')
      .set('Authorization', token(sessao))
      .send({ senhaAtual: senha, novaSenha: 'Outra senha segura 123' })
      .then((r) => r);
    await iniciada;
    await request(app.getHttpServer())
      .post('/v1/auth/logout')
      .set('Authorization', token(sessao))
      .send({ refreshToken: sessao.body.refreshToken })
      .expect(204);
    liberar();
    expect((await troca).status).toBe(401);
    aoGerarHash = undefined;
    await login(email, senha).expect(200);
  });

  it('não sobrescreve uma senha alterada enquanto o hash é gerado', async () => {
    const sessao = await login(email, senha).expect(200);
    let iniciou!: () => void;
    let liberar!: () => void;
    const iniciada = new Promise<void>((resolve) => {
      iniciou = resolve;
    });
    const espera = new Promise<void>((resolve) => {
      liberar = resolve;
    });
    aoGerarHash = async () => {
      iniciou();
      await espera;
    };
    const troca = request(app.getHttpServer())
      .put('/v1/conta/senha')
      .set('Authorization', token(sessao))
      .send({ senhaAtual: senha, novaSenha: 'Senha concorrente 123' })
      .then((r) => r);
    await iniciada;
    const hash = await argon2.hash('Senha definida em paralelo', {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    await owner.query('UPDATE usuarios SET senha_hash = $2 WHERE id = $1', [usuarioId, hash]);
    liberar();
    expect((await troca).status).toBe(401);
    aoGerarHash = undefined;
    const [u] = (await owner.query('SELECT senha_hash FROM usuarios WHERE id = $1', [usuarioId])) as {
      senha_hash: string;
    }[];
    expect(u!.senha_hash).toBe(hash);
  });
});
