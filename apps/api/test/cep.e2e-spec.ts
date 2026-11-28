import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configurarAplicacao } from '../src/app.setup.js';

describe('GET /v1/cep/{cep} (e2e)', () => {
  let app: INestApplication;
  let viaCepStub: Server;
  let requisicoesUpstream = 0;

  beforeAll(async () => {
    viaCepStub = createServer((req, res) => {
      requisicoesUpstream += 1;
      res.setHeader('Content-Type', 'application/json');

      if (req.url === '/ws/01001000/json/') {
        res.end(JSON.stringify({
          cep: '01001-000',
          logradouro: '',
          bairro: '',
          localidade: 'São Paulo',
          uf: 'SP',
        }));
      } else if (req.url === '/ws/00000000/json/') {
        res.end(JSON.stringify({ erro: 'true' }));
      } else if (req.url === '/ws/00000001/json/') {
        res.end(JSON.stringify({ erro: true }));
      } else if (req.url === '/ws/11111111/json/') {
        res.statusCode = 503;
        res.end(JSON.stringify({ erro: 'temporariamente indisponível' }));
      } else if (req.url === '/ws/22222222/json/') {
        res.end('{ resposta inválida');
      } else if (req.url === '/ws/33333333/json/') {
        res.flushHeaders();
        setTimeout(() => res.end(JSON.stringify({
          cep: '33333-333',
          logradouro: 'Rua de teste',
          bairro: 'Centro',
          localidade: 'Cidade Teste',
          uf: 'SP',
        })), 900);
      } else {
        res.statusCode = 404;
        res.end('{}');
      }
    });
    await new Promise<void>((resolve) => viaCepStub.listen(0, '127.0.0.1', resolve));
    const { port } = viaCepStub.address() as AddressInfo;
    process.env.VIACEP_BASE_URL = `http://127.0.0.1:${port}/ws`;
    process.env.VIACEP_TIMEOUT_MS = '500';

    const { AppCoreModule } = await import('../src/app-core.module.js');
    const moduloRef = await Test.createTestingModule({ imports: [AppCoreModule] }).compile();
    app = moduloRef.createNestApplication({ rawBody: true });
    configurarAplicacao(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (viaCepStub) await new Promise<void>((resolve, reject) => viaCepStub.close((erro) => erro ? reject(erro) : resolve()));
  });

  it('consulta o ViaCEP sem autenticação e aceita campos de endereço vazios', async () => {
    const resposta = await request(app.getHttpServer()).get('/v1/cep/01001000').expect(200);

    expect(resposta.body).toEqual({
      cep: '01001000',
      logradouro: '',
      bairro: '',
      cidade: 'São Paulo',
      uf: 'SP',
      regiaoFreteDigito: '0',
    });
    expect(resposta.headers['content-type']).toContain('application/json');
  });

  it('retorna 404 contratual para CEP não localizado e permite fallback manual', async () => {
    const resposta = await request(app.getHttpServer()).get('/v1/cep/00000000').expect(404);

    expect(resposta.headers['content-type']).toContain('application/problem+json');
    expect(resposta.body).toEqual(expect.objectContaining({
      status: 404,
      codigo: 'RECURSO_NAO_ENCONTRADO',
      detail: expect.stringContaining('manualmente'),
    }));
  });

  it('também reconhece erro booleano do ViaCEP como CEP inexistente', async () => {
    const resposta = await request(app.getHttpServer()).get('/v1/cep/00000001').expect(404);
    expect(resposta.body.codigo).toBe('RECURSO_NAO_ENCONTRADO');
  });

  it('retorna 503 contratual se o ViaCEP estiver indisponível', async () => {
    const resposta = await request(app.getHttpServer()).get('/v1/cep/11111111').expect(503);

    expect(resposta.headers['content-type']).toContain('application/problem+json');
    expect(resposta.body).toEqual(expect.objectContaining({
      status: 503,
      codigo: 'SERVICO_CEP_INDISPONIVEL',
      detail: expect.stringContaining('manualmente'),
    }));
  });

  it('trata corpo upstream inválido como 503', async () => {
    const resposta = await request(app.getHttpServer()).get('/v1/cep/22222222').expect(503);

    expect(resposta.body.codigo).toBe('SERVICO_CEP_INDISPONIVEL');
  });

  it('aplica timeout total também durante a leitura do corpo upstream', async () => {
    const inicio = Date.now();
    const resposta = await request(app.getHttpServer()).get('/v1/cep/33333333').expect(503);

    expect(Date.now() - inicio).toBeLessThan(850);
    expect(resposta.body.codigo).toBe('SERVICO_CEP_INDISPONIVEL');
  });

  it('rejeita CEP que não tenha exatamente 8 dígitos com 400 sem consultar upstream', async () => {
    const chamadasAntes = requisicoesUpstream;
    const resposta = await request(app.getHttpServer()).get('/v1/cep/1234-567').expect(400);

    expect(resposta.headers['content-type']).toContain('application/problem+json');
    expect(resposta.body).toEqual(expect.objectContaining({
      status: 400,
      codigo: 'VALIDACAO_ENTRADA',
      erros: [expect.objectContaining({ campo: 'cep', ponteiro: '/cep' })],
    }));
    expect(requisicoesUpstream).toBe(chamadasAntes);
  });
});
