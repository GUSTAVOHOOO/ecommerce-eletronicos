import './setup-e2e-env.js';
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import { Controller, Get, HttpCode, Post, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerStorageService } from '@nestjs/throttler';
import request from 'supertest';
import { AppCoreModule } from '../src/app-core.module.js';
import { configurarAplicacao } from '../src/app.setup.js';
import { AcessoGuard } from '../src/common/auth/acesso.guard.js';
import { ClienteOuVisitante, Papeis, Publico } from '../src/common/auth/acesso.js';
import { ProblemaException } from '../src/common/errors/problema.exception.js';
import { AppLoggerService } from '../src/common/logger/app-logger.service.js';
import { LimiteGlobalService, STORAGE_LIMITE_TAXA } from '../src/common/rate-limit/limite-global.service.js';
import { LimiteTaxa } from '../src/common/rate-limit/limite-taxa.decorator.js';
import { AuthService } from '../src/modules/auth/auth.service.js';

@Controller('limite-teste')
class TesteController {
  @Publico() @Get('a') a() {
    return 'ok';
  }
  @Publico() @Get('b') b() {
    return 'ok';
  }
  @Papeis('CLIENTE') @Get('privada') privada() {
    return 'ok';
  }
  @Papeis('ADMINISTRADOR') @Get('negada') negada() {
    return 'ok';
  }
  @ClienteOuVisitante() @LimiteTaxa('CUPOM_QUERY') @Get('carrinho') carrinho() {
    return 'ok';
  }
  @Papeis('CLIENTE') @HttpCode(200) @LimiteTaxa('CUPOM_BODY') @Post('revisao') revisao() {
    return 'ok';
  }
  @Papeis('CLIENTE') @LimiteTaxa('CRIAR_PEDIDO') @Post('pedidos') pedidos() {
    return 'ok';
  }
}

const sessao = {
  usuarioId: 'cliente',
  sessaoId: 'sessao',
  papel: 'CLIENTE',
  trocaSenhaObrigatoria: false,
};
let validacoes = 0;
const verificarSessao = async (header?: string) => {
  validacoes++;
  if (header === 'Bearer valido') return sessao;
  throw new ProblemaException({
    status: 401,
    codigo: 'NAO_AUTENTICADO',
    title: 'Não autenticado',
    detail: 'Sessão inválida.',
  });
};

describe('Limite global HTTP', () => {
  let app: INestApplication;
  let storage: ThrottlerStorageService;
  before(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppCoreModule],
      controllers: [TesteController],
      providers: [
        ThrottlerStorageService,
        { provide: STORAGE_LIMITE_TAXA, useExisting: ThrottlerStorageService },
        { provide: 'LIMITE_GLOBAL', useClass: LimiteGlobalService },
        { provide: AuthService, useValue: { verificarSessao } },
        { provide: APP_GUARD, useClass: AcessoGuard },
      ],
    }).compile();
    app = modulo.createNestApplication();
    configurarAplicacao(app);
    mock.method(app.get(AppLoggerService), 'registrar', () => {});
    await app.init();
    storage = app.get(ThrottlerStorageService);
  });
  beforeEach(() => {
    storage.onApplicationShutdown();
    validacoes = 0;
  });
  after(async () => {
    await app.close();
  });

  it('compartilha rotas públicas, retorna Problem Details e libera após expiração', async () => {
    const agora = Date.now();
    const relogio = mock.method(Date, 'now', () => agora);
    try {
      for (let i = 0; i < 300; i++)
        await request(app.getHttpServer())
          .get(`/v1/limite-teste/${i % 2 ? 'a' : 'b'}`)
          .expect(200);
      const resposta = await request(app.getHttpServer()).get('/v1/limite-teste/a').expect(429);
      assert.match(resposta.headers['content-type'] ?? '', /application\/problem\+json/);
      assert.equal(resposta.headers['retry-after'], '60');
      assert.equal(
        resposta.body.type,
        'https://api.loja-eletronicos.local/erros/limite-requisicoes-excedido',
      );
      assert.equal(resposta.body.status, 429);
      assert.equal(resposta.body.codigo, 'LIMITE_REQUISICOES_EXCEDIDO');
      assert.equal(resposta.body.instance, '/v1/limite-teste/a');
      for (const campo of ['title', 'detail', 'correlationId'])
        assert.equal(typeof resposta.body[campo], 'string');
      await request(app.getHttpServer()).get('/saude').expect(200);
      relogio.mock.mockImplementation(() => agora + 60_000);
      await request(app.getHttpServer()).get('/v1/limite-teste/b').expect(200);
    } finally {
      relogio.mock.restore();
    }
  });

  it('usa usuário validado inclusive para 403, sem repetir validação', async () => {
    for (let i = 0; i < 300; i++)
      await request(app.getHttpServer())
        .get(`/v1/limite-teste/${i % 2 ? 'negada' : 'privada'}`)
        .set('Authorization', 'Bearer valido')
        .expect(i % 2 ? 403 : 200);
    await request(app.getHttpServer())
      .get('/v1/limite-teste/privada')
      .set('Authorization', 'Bearer valido')
      .expect(429);
    assert.equal(validacoes, 301);
    await request(app.getHttpServer()).get('/v1/limite-teste/a').expect(200);
  });

  it('conta credenciais rejeitadas no IP e ignora encaminhamento sem segredo', async () => {
    for (let i = 0; i < 300; i++)
      await request(app.getHttpServer())
        .get('/v1/limite-teste/privada')
        .set('Authorization', 'Bearer invalido')
        .set('X-Forwarded-For', `192.0.2.${(i % 250) + 1}`)
        .expect(401);
    await request(app.getHttpServer())
      .get('/v1/limite-teste/a')
      .set('X-Forwarded-For', '198.51.100.1')
      .set('X-BFF-Proxy-Secret', 'falso')
      .expect(429);
    await request(app.getHttpServer())
      .get('/v1/limite-teste/a')
      .set('X-Forwarded-For', '198.51.100.1')
      .set('X-BFF-Proxy-Secret', process.env.BFF_PROXY_SHARED_SECRET!)
      .expect(200);
    await request(app.getHttpServer())
      .get('/v1/limite-teste/a')
      .set('X-Forwarded-For', '198.51.100.1, 198.51.100.2')
      .set('X-BFF-Proxy-Secret', process.env.BFF_PROXY_SHARED_SECRET!)
      .expect(429);
  });

  it('aplica limites de 10/min de D-52 para cupom (query/body) e criação de pedido em buckets separados', async () => {
    // Visitante em carrinho: sem cupomCodigo não consome bucket de cupom
    for (let i = 0; i < 12; i++)
      await request(app.getHttpServer()).get('/v1/limite-teste/carrinho').expect(200);
    // Visitante com cupomCodigo: 10 passam, 11a dá 429 com Retry-After
    for (let i = 0; i < 10; i++)
      await request(app.getHttpServer()).get('/v1/limite-teste/carrinho?cupomCodigo=DESC10').expect(200);
    const cupomVisitante = await request(app.getHttpServer())
      .get('/v1/limite-teste/carrinho?cupomCodigo=DESC10')
      .expect(429);
    assert.equal(cupomVisitante.body.codigo, 'LIMITE_REQUISICOES_EXCEDIDO');
    assert.ok(Number(cupomVisitante.headers['retry-after']) >= 1);

    // Autenticado compartilha bucket de cupom entre carrinho e revisão (5 + 5 = 10; 11a dá 429)
    for (let i = 0; i < 5; i++)
      await request(app.getHttpServer())
        .get('/v1/limite-teste/carrinho?cupomCodigo=DESC10')
        .set('Authorization', 'Bearer valido')
        .expect(200);
    for (let i = 0; i < 5; i++)
      await request(app.getHttpServer())
        .post('/v1/limite-teste/revisao')
        .set('Authorization', 'Bearer valido')
        .send({ cupomCodigo: 'DESC10' })
        .expect(200);
    const cupomCliente = await request(app.getHttpServer())
      .post('/v1/limite-teste/revisao')
      .set('Authorization', 'Bearer valido')
      .send({ cupomCodigo: 'DESC10' })
      .expect(429);
    assert.equal(cupomCliente.body.codigo, 'LIMITE_REQUISICOES_EXCEDIDO');
    // Revisão sem cupomCodigo continua liberada
    await request(app.getHttpServer())
      .post('/v1/limite-teste/revisao')
      .set('Authorization', 'Bearer valido')
      .send({})
      .expect(200);

    // Criação de pedido tem bucket separado de 10/min por usuário
    for (let i = 0; i < 10; i++)
      await request(app.getHttpServer())
        .post('/v1/limite-teste/pedidos')
        .set('Authorization', 'Bearer valido')
        .send({})
        .expect(201);
    const pedidoBloqueado = await request(app.getHttpServer())
      .post('/v1/limite-teste/pedidos')
      .set('Authorization', 'Bearer valido')
      .send({})
      .expect(429);
    assert.equal(pedidoBloqueado.body.codigo, 'LIMITE_REQUISICOES_EXCEDIDO');
    assert.ok(Number(pedidoBloqueado.headers['retry-after']) >= 1);
    // Bucket global continua liberado
    await request(app.getHttpServer())
      .get('/v1/limite-teste/privada')
      .set('Authorization', 'Bearer valido')
      .expect(200);
  });
});
