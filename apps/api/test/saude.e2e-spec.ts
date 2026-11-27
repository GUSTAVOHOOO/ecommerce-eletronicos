import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Body, Controller, type INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsInt, IsString, Min } from 'class-validator';
import request from 'supertest';
import { AppCoreModule } from '../src/app-core.module.js';
import { configurarAplicacao } from '../src/app.setup.js';
import { HEADER_CORRELATION_ID } from '../src/common/middleware/correlation-id.middleware.js';

class EntradaTesteValidacaoDto {
  @IsString()
  nome!: string;

  @IsInt()
  @Min(1)
  quantidade!: number;
}

@Controller('teste-validacao-interna')
class TesteValidacaoController {
  @Post()
  eco(@Body() corpo: EntradaTesteValidacaoDto) {
    return corpo;
  }
}

describe('Esteira HTTP base e healthcheck sem banco (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduloRef = await Test.createTestingModule({
      imports: [AppCoreModule],
      controllers: [TesteValidacaoController],
    }).compile();

    app = moduloRef.createNestApplication({ rawBody: true });
    configurarAplicacao(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /saude responde 200 OK com X-Correlation-Id gerado e sem CORS', async () => {
    const resposta = await request(app.getHttpServer()).get('/saude').expect(200);

    expect(resposta.body).toEqual(
      expect.objectContaining({
        status: 'ok',
        servico: 'api',
        versao: '1.0.0',
      }),
    );
    expect(typeof resposta.body.timestamp).toBe('string');
    expect(resposta.headers['x-correlation-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(resposta.headers['access-control-allow-origin']).toBeUndefined();
    expect(resposta.headers['x-powered-by']).toBeUndefined();
  });

  it('GET /saude ecoa X-Correlation-Id válido enviado na requisição', async () => {
    const correlationId = '550e8400-e29b-41d4-a716-446655440000';
    const resposta = await request(app.getHttpServer())
      .get('/saude')
      .set(HEADER_CORRELATION_ID, correlationId)
      .expect(200);

    expect(resposta.headers['x-correlation-id']).toBe(correlationId);
  });

  it('rota desconhecida sob /v1 retorna 404 em Problem Details RFC 9457', async () => {
    const correlationId = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
    const resposta = await request(app.getHttpServer())
      .get('/v1/rota-que-nao-existe')
      .set(HEADER_CORRELATION_ID, correlationId)
      .expect(404);

    expect(resposta.headers['content-type']).toContain('application/problem+json');
    expect(resposta.headers['x-correlation-id']).toBe(correlationId);
    expect(resposta.body).toEqual({
      type: 'https://api.loja-eletronicos.local/erros/recurso-nao-encontrado',
      title: 'Recurso não encontrado',
      status: 404,
      detail: expect.any(String),
      instance: '/v1/rota-que-nao-existe',
      correlationId,
      codigo: 'RECURSO_NAO_ENCONTRADO',
      erros: [],
    });
  });

  it('ValidationPipe global recusa campos extras (forbidNonWhitelisted) em Problem Details RFC 9457', async () => {
    const resposta = await request(app.getHttpServer())
      .post('/v1/teste-validacao-interna')
      .send({ nome: 'Notebook', quantidade: 2, precoCentavos: 1 })
      .expect(400);

    expect(resposta.headers['content-type']).toContain('application/problem+json');
    expect(resposta.body).toEqual(
      expect.objectContaining({
        status: 400,
        codigo: 'VALIDACAO_ENTRADA',
        instance: '/v1/teste-validacao-interna',
      }),
    );
    expect(resposta.body.erros).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          campo: 'precoCentavos',
          ponteiro: '/precoCentavos',
        }),
      ]),
    );
  });
});
