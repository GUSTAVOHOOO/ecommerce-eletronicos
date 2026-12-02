import { afterEach, describe, expect, it } from '@jest/globals';
import { Controller, type INestApplication, Post, Req } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { configurarAplicacao } from './app.setup.js';
import { AppLoggerService } from './common/logger/app-logger.service.js';

@Controller('eco')
class EcoController {
  @Post()
  ecoar(@Req() req: Request & { rawBody?: Buffer }) {
    return { rawBody: req.rawBody?.toString('utf8') ?? null, body: req.body as unknown };
  }
}

const loggerFalso = { log() {}, error() {}, warn() {}, debug() {}, verbose() {}, fatal() {} };

describe('configurarAplicacao', () => {
  let app: INestApplication | undefined;
  afterEach(async () => app?.close());

  it('captura rawBody do JSON mesmo com o app criado sem { rawBody: true } (e2e de webhook)', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [EcoController],
      providers: [{ provide: AppLoggerService, useValue: loggerFalso }],
    }).compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    await app.init();

    const bruto = '{ "a" :  1 }';
    const resposta = await request(app.getHttpServer())
      .post('/v1/eco')
      .set('Content-Type', 'application/json')
      .send(bruto);

    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({ rawBody: bruto, body: { a: 1 } });
    // Sobe um app Nest inteiro: com a máquina carregada passa dos 5 s padrão do Jest.
  }, 30_000);
});
