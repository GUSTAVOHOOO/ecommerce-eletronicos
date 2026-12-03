import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createHash, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RecuperacaoSenhaController } from '../src/modules/auth/recuperacao-senha.controller.js';
import { RecuperacaoSenhaService } from '../src/modules/auth/recuperacao-senha.service.js';
import { SenhaService } from '../src/modules/auth/senha.service.js';
import { EmailService } from '../src/modules/integracoes/email.service.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;
executar('Recuperação de senha (PostgreSQL)', () => {
  let app: INestApplication;
  let banco: DataSource;
  let bancoApi: DataSource;
  let usuarioId: string;
  const email = `recuperacao-${randomUUID()}@example.com`;
  const enviados: string[] = [];
  const enviar = jest.fn(async (_email: string, token: string) => {
    enviados.push(token);
  });
  const gerarHash = jest.fn(async (senha: string) => `hash:${senha}`);
  const post = (rota = '') => request(app.getHttpServer()).post(`/v1/auth/recuperacao-senha${rota}`);

  beforeAll(async () => {
    banco = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_MIGRATIONS });
    bancoApi = new DataSource({ type: 'postgres', url: process.env.DATABASE_URL_API });
    await Promise.all([banco.initialize(), bancoApi.initialize()]);
    const [usuario] = (await banco.query(
      "INSERT INTO usuarios (papel, nome, email, senha_hash, troca_senha_obrigatoria) VALUES ('ADMINISTRADOR', 'Teste recuperação', $1, 'anterior', true) RETURNING id",
      [email],
    )) as { id: string }[];
    usuarioId = usuario!.id;
    const modulo = await Test.createTestingModule({
      controllers: [RecuperacaoSenhaController],
      providers: [
        RecuperacaoSenhaService,
        { provide: DataSource, useValue: bancoApi },
        { provide: SenhaService, useValue: { gerarHash } },
        { provide: EmailService, useValue: { enviarRecuperacaoSenha: enviar } },
      ],
    }).compile();
    app = modulo.createNestApplication();
    app.setGlobalPrefix('v1');
    await app.init();
  });

  beforeEach(async () => {
    enviados.length = 0;
    await banco.query('DELETE FROM tokens_recuperacao_senha WHERE usuario_id = $1', [usuarioId]);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (bancoApi?.isInitialized) await bancoApi.destroy();
    if (banco?.isInitialized) {
      await banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = $1', [usuarioId]);
      await banco.query('DELETE FROM tokens_recuperacao_senha WHERE usuario_id = $1', [usuarioId]);
      await banco.query('DELETE FROM usuarios WHERE id = $1', [usuarioId]);
      await banco.destroy();
    }
  });

  it('limita pedidos concorrentes, preserva resposta uniforme e armazena apenas hashes', async () => {
    await post().send({ email, extra: true }).expect(400);
    const respostas = await Promise.all(Array.from({ length: 6 }, () => post().send({ email })));
    const ausente = await post()
      .send({ email: `ausente-${randomUUID()}@example.com` })
      .expect(202);
    expect(respostas.every((r) => r.status === 202 && r.body.mensagem === ausente.body.mensagem)).toBe(
      true,
    );
    expect(enviados).toHaveLength(3);
    const linhas = (await banco.query(
      'SELECT token_hash, expira_em, criado_em FROM tokens_recuperacao_senha WHERE usuario_id = $1',
      [usuarioId],
    )) as { token_hash: Buffer; expira_em: Date; criado_em: Date }[];
    expect(linhas).toHaveLength(3);
    expect(linhas.map((l) => l.token_hash.toString('hex')).sort()).toEqual(
      enviados.map((t) => createHash('sha256').update(t).digest('hex')).sort(),
    );
    expect(linhas.every((l) => l.expira_em.getTime() - l.criado_em.getTime() === 30 * 60_000)).toBe(
      true,
    );
  });

  it('confirma uma vez sob concorrência, invalida links e revoga todas as sessões', async () => {
    await post().send({ email }).expect(202);
    await post().send({ email }).expect(202);
    await banco.query(
      "INSERT INTO tokens_renovacao (usuario_id, sessao_id, token_hash, expira_em) VALUES ($1, uuidv7(), $2, clock_timestamp() + interval '1 day')",
      [usuarioId, createHash('sha256').update(randomUUID()).digest()],
    );
    const token = enviados[0]!;
    const respostas = await Promise.all(
      Array.from({ length: 2 }, () =>
        post('/confirmacao').send({ token, novaSenha: 'nova senha segura' }),
      ),
    );
    expect(respostas.map((r) => r.status).sort()).toEqual([204, 410]);
    expect(respostas.find((r) => r.status === 410)?.body.codigo).toBe('TOKEN_EXPIRADO_OU_USADO');
    await post('/confirmacao').send({ token: enviados[1], novaSenha: 'nova senha segura' }).expect(410);
    const [usuario] = await banco.query(
      'SELECT senha_hash, troca_senha_obrigatoria FROM usuarios WHERE id = $1',
      [usuarioId],
    );
    expect(usuario).toEqual({ senha_hash: 'hash:nova senha segura', troca_senha_obrigatoria: false });
    const [sessao] = await banco.query(
      'SELECT revogado_em, motivo_revogacao FROM tokens_renovacao WHERE usuario_id = $1',
      [usuarioId],
    );
    expect(sessao.revogado_em).toBeInstanceOf(Date);
    expect(sessao.motivo_revogacao).toBe('TROCA_SENHA');
  });

  it('recusa links expirados e mantém a resposta uniforme para conta inativa', async () => {
    const token = randomUUID();
    await banco.query(
      "INSERT INTO tokens_recuperacao_senha (usuario_id, token_hash, criado_em, expira_em) VALUES ($1, $2, clock_timestamp() - interval '31 minutes', clock_timestamp() - interval '1 minute')",
      [usuarioId, createHash('sha256').update(token).digest()],
    );
    await post('/confirmacao').send({ token, novaSenha: 'nova senha segura' }).expect(410);
    await banco.query(
      'UPDATE usuarios SET ativo = false, desativado_em = clock_timestamp() WHERE id = $1',
      [usuarioId],
    );
    const resposta = await post().send({ email }).expect(202);
    expect(resposta.body.mensagem).toBe(
      'Se houver uma conta com esse e-mail, enviamos um link de recuperação.',
    );
    expect(enviados).toHaveLength(0);
  });
});
