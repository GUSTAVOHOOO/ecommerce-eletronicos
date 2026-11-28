import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { configurarAplicacao } from '../src/app.setup.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;
executar('Endereços da conta (PostgreSQL)', () => {
  let app: INestApplication;
  let banco: DataSource;
  const ids: string[] = [];
  const emails: string[] = [];
  const tokens: string[] = [];
  const senha = 'senha segura de teste';
  const endereco = {
    apelido: 'Casa',
    destinatario: 'Pessoa Teste',
    cep: '01310100',
    logradouro: 'Avenida',
    numero: '10',
    bairro: 'Centro',
    cidade: 'São Paulo',
    uf: 'SP',
  };
  const rota = '/v1/conta/enderecos';
  const auth = (indice: number) => `Bearer ${tokens[indice]}`;

  beforeAll(async () => {
    banco = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    await banco.initialize();
    const hash = await argon2.hash(senha, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    for (let i = 0; i < 2; i++) {
      const email = `endereco-${randomUUID()}@example.com`;
      emails.push(email);
      const cpf = String(
        BigInt(`0x${randomUUID().replace(/-/g, '').slice(0, 12)}`) % 100000000000n,
      ).padStart(11, '0');
      const [u] = (await banco.query(
        "INSERT INTO usuarios (papel, nome, email, senha_hash, cpf, telefone, email_verificado_em) VALUES ('CLIENTE', 'Teste Endereço', $1, $2, $3, '11999999999', now()) RETURNING id",
        [email, hash, cpf],
      )) as { id: string }[];
      ids.push(u!.id);
    }
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    await app.init();
    for (const email of emails) {
      const resposta = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email, senha })
        .expect(200);
      tokens.push(resposta.body.accessToken as string);
    }
  }, 30000);

  beforeEach(async () => {
    await banco.query('DELETE FROM enderecos_entrega WHERE cliente_id = ANY($1::uuid[])', [ids]);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (banco?.isInitialized) {
      await banco.query('DELETE FROM enderecos_entrega WHERE cliente_id = ANY($1::uuid[])', [ids]);
      await banco.query(
        'UPDATE tokens_renovacao SET substituido_por_id = NULL WHERE usuario_id = ANY($1::uuid[])',
        [ids],
      );
      await banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [ids]);
      await banco.query('DELETE FROM tentativas_login WHERE email = ANY($1::citext[])', [emails]);
      await banco.query('DELETE FROM usuarios WHERE id = ANY($1::uuid[])', [ids]);
      await banco.destroy();
    }
  });

  it('valida DTOs e protege a posse, sem depender do ViaCEP', async () => {
    await request(app.getHttpServer())
      .post(rota)
      .set('Authorization', auth(0))
      .send({ ...endereco, extra: 1 })
      .expect(400);
    await request(app.getHttpServer())
      .post(rota)
      .set('Authorization', auth(0))
      .send({ ...endereco, cep: '01310-100' })
      .expect(400);
    await request(app.getHttpServer())
      .post(rota)
      .set('Authorization', auth(0))
      .send({ ...endereco, uf: 'XX' })
      .expect(400);
    const criado = await request(app.getHttpServer())
      .post(rota)
      .set('Authorization', auth(0))
      .send(endereco)
      .expect(201);
    expect(criado.body).toEqual(
      expect.objectContaining({ padrao: true, regiaoFreteDigito: '0', complemento: null }),
    );
    const id = criado.body.id as string;
    const atualizado = await request(app.getHttpServer())
      .patch(`${rota}/${id}`)
      .set('Authorization', auth(0))
      .send({ cep: '90000000', padrao: false })
      .expect(200);
    expect(atualizado.body).toEqual(expect.objectContaining({ padrao: true, regiaoFreteDigito: '9' }));
    await request(app.getHttpServer())
      .patch(`${rota}/${id}`)
      .set('Authorization', auth(0))
      .send({})
      .expect(400);
    await request(app.getHttpServer())
      .patch(`${rota}/invalido`)
      .set('Authorization', auth(0))
      .send({ apelido: 'Outro' })
      .expect(400);
    await request(app.getHttpServer())
      .patch(`${rota}/${id}`)
      .set('Authorization', auth(1))
      .send({ apelido: 'Outro' })
      .expect(404);
    await request(app.getHttpServer()).delete(`${rota}/${id}`).set('Authorization', auth(1)).expect(404);
    const outro = await request(app.getHttpServer()).get(rota).set('Authorization', auth(1)).expect(200);
    expect(outro.body.itens).toEqual([]);
  });

  it('serializa limite e padrão nas operações concorrentes e promove ao excluir', async () => {
    await request(app.getHttpServer())
      .post(rota)
      .set('Authorization', auth(0))
      .send(endereco)
      .expect(201);
    const respostas = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        request(app.getHttpServer())
          .post(rota)
          .set('Authorization', auth(0))
          .send({ ...endereco, apelido: `Endereço ${i}`, padrao: true }),
      ),
    );
    expect(respostas.map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 409, 409]);
    expect(
      respostas
        .filter((r) => r.status === 409)
        .every((r) => r.body.codigo === 'LIMITE_ENDERECOS_ATINGIDO'),
    ).toBe(true);
    let lista = (await request(app.getHttpServer()).get(rota).set('Authorization', auth(0)).expect(200))
      .body.itens as { id: string; padrao: boolean }[];
    expect(lista).toHaveLength(5);
    expect(lista.filter((e) => e.padrao)).toHaveLength(1);
    const alvos = lista.filter((e) => !e.padrao).slice(0, 2);
    const alteracoes = await Promise.all(
      alvos.map((e) =>
        request(app.getHttpServer())
          .patch(`${rota}/${e.id}`)
          .set('Authorization', auth(0))
          .send({ padrao: true }),
      ),
    );
    expect(alteracoes.map((r) => r.status)).toEqual([200, 200]);
    lista = (await request(app.getHttpServer()).get(rota).set('Authorization', auth(0)).expect(200)).body
      .itens as typeof lista;
    expect(lista.filter((e) => e.padrao)).toHaveLength(1);
    const padrao = lista.find((e) => e.padrao)!;
    const maisRecente = lista.find((e) => e.id !== padrao.id)!;
    await request(app.getHttpServer())
      .delete(`${rota}/${padrao.id}`)
      .set('Authorization', auth(0))
      .expect(204);
    lista = (await request(app.getHttpServer()).get(rota).set('Authorization', auth(0)).expect(200)).body
      .itens as typeof lista;
    expect(lista.filter((e) => e.padrao).map((e) => e.id)).toEqual([maisRecente.id]);
  });
});
