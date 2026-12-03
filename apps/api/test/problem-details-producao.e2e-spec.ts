/**
 * Gate do Marco 4 (X8), item 2: Problem Details com a API em NODE_ENV=production (plano 9.6, TC-SEG-04,
 * RNF-COM-02, RNF-SEG-24). Todo 4xx/5xx tem de sair como application/problem+json com type, title,
 * status, detail e correlationId (igual ao X-Correlation-Id), sem stack, sem caminho de arquivo e sem SQL
 * (`falhasProblemDetails`). A suíte de contrato sob o Prism faz a mesma checagem em todo erro, mas com a
 * API em `test`.
 *
 * Por que um arquivo à parte: o ConfigModule valida o ambiente e decide `ignoreEnvFile` no import do
 * AppModule, e o registro de módulos do Jest é por arquivo. Aqui o NODE_ENV vira `production` antes do
 * `amb.iniciar()` (que importa o AppModule) e volta no afterAll. Em produção o ConfigModule também lê o
 * .env de apps/api, mas o process.env vence: as variáveis que importam são definidas aqui (a lista de
 * senhas vazadas tem de ser https em produção; nenhum caso desta suíte a consulta) ou no setup dos e2e.
 *
 * Chamadas direto na API (sem o Prism). O ViaCEP é o stub local (`iniciarStubsExternos`), que dá o 503.
 * Nenhum caso grava auditoria; os internos do teste são removidos com removerUsuariosDeTeste.
 */
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Response } from 'supertest';
import { LIMITE_UPLOAD_BYTES, pngComTamanho } from './apoio-admin-catalogo.js';
import { CEP_INDISPONIVEL, falhasProblemDetails, iniciarStubsExternos, type StubsExternos } from './apoio-contrato.js';
import { AmbienteLogistica } from './apoio-logistica.js';
import type { ClienteTeste } from './apoio-pagamentos.js';
import { removerUsuariosDeTeste } from './apoio-usuarios.js';

const executar = process.env.AUTH_E2E_DATABASE === '1' ? describe : describe.skip;

const VARIAVEIS = ['NODE_ENV', 'VIACEP_BASE_URL', 'VIACEP_TIMEOUT_MS', 'SENHAS_VAZADAS_BASE_URL'] as const;

executar('Problem Details com a API em NODE_ENV=production (PostgreSQL)', () => {
  const amb = new AmbienteLogistica();
  const original = new Map(VARIAVEIS.map((nome) => [nome, process.env[nome]]));
  let stubs: StubsExternos | undefined;
  let cliente: ClienteTeste;
  let naoVerificado: ClienteTeste;
  let operador: ClienteTeste;
  let administrador: ClienteTeste;

  beforeAll(async () => {
    stubs = await iniciarStubsExternos();
    process.env.NODE_ENV = 'production';
    process.env.VIACEP_BASE_URL = stubs.viaCepUrl;
    process.env.VIACEP_TIMEOUT_MS = '1000';
    process.env.SENHAS_VAZADAS_BASE_URL = 'https://api.pwnedpasswords.com';
    await amb.iniciar();
    cliente = await amb.criarCliente('pd-producao');
    await amb.banco.query('UPDATE usuarios SET email_verificado_em = now() WHERE id = $1', [cliente.id]);
    naoVerificado = await amb.criarCliente('pd-producao-reenvio');
    operador = await amb.criarUsuarioInternoAutenticado('OPERADOR_LOGISTICO', 'pd-producao');
    administrador = await amb.criarUsuarioInternoAutenticado('ADMINISTRADOR', 'pd-producao');
  }, 120_000);

  afterAll(async () => {
    try {
      if (amb.banco?.isInitialized) {
        const internos = [operador?.id, administrador?.id].filter((id): id is string => !!id);
        await amb.banco.query('DELETE FROM tokens_renovacao WHERE usuario_id = ANY($1::uuid[])', [internos]);
        await removerUsuariosDeTeste(amb.banco, internos);
      }
    } finally {
      // Falha na limpeza não pode deixar a app nem os stubs abertos (o Jest ficaria pendurado).
      try {
        await amb.encerrar();
      } finally {
        await stubs?.encerrar();
        for (const [nome, valor] of original) {
          if (valor === undefined) delete process.env[nome];
          else process.env[nome] = valor;
        }
      }
    }
  }, 60_000);

  function conferir(caso: string, resposta: Response, esperado: number): void {
    expect({ caso, status: resposta.status, falhas: falhasProblemDetails(resposta) }).toEqual({
      caso,
      status: esperado,
      falhas: [],
    });
  }

  it('a API do teste está mesmo em NODE_ENV=production', () => {
    expect(amb.app.get(ConfigService).get('NODE_ENV')).toBe('production');
  });

  it('400, 401, 403, 404, 409, 410, 413, 422, 429 e 503 saem como Problem Details sem detalhe interno', async () => {
    const http = () => amb.http();
    conferir('400 corpo inválido no login', await http().post('/v1/auth/login').send({}), 400);
    conferir('401 sem token', await http().get('/v1/conta'), 401);
    conferir('403 Operador na Lista de Desejos', await http().get('/v1/lista-desejos').set('Authorization', operador.auth), 403);
    conferir('404 Produto inexistente', await http().get(`/v1/produtos/inexistente-${randomUUID()}`), 404);

    const reenviar = (auth: string) => http().post('/v1/auth/verificacao-email/reenvio').set('Authorization', auth);
    conferir('409 e-mail já verificado', await reenviar(cliente.auth), 409);
    expect((await reenviar(naoVerificado.auth)).status).toBe(202);
    conferir('429 reenvio antes de 60 s', await reenviar(naoVerificado.auth), 429);

    const token = randomBytes(32).toString('base64url');
    conferir('410 token de verificação desconhecido', await http().post('/v1/auth/verificacao-email').send({ token }), 410);

    const grande = await http()
      .post(`/v1/admin/produtos/${randomUUID()}/imagens`)
      .set('Authorization', administrador.auth)
      .attach('arquivo', await pngComTamanho(LIMITE_UPLOAD_BYTES + 1), { filename: 'grande.png', contentType: 'image/png' });
    conferir('413 imagem acima de 5 MB', grande, 413);

    // Subcategoria existente como pai: HIERARQUIA_CATEGORIA_INVALIDA, sem criar nada.
    const [subcategoria] = (await amb.banco.query('SELECT id FROM categorias WHERE nivel = 2 LIMIT 1')) as Array<{ id: string }>;
    if (!subcategoria) throw new Error('Nenhuma Subcategoria no banco para o caso 422');
    const hierarquia = await http()
      .post('/v1/admin/categorias')
      .set('Authorization', administrador.auth)
      .send({ nome: `Neta PD ${randomUUID()}`, categoriaPaiId: subcategoria.id });
    conferir('422 Categoria abaixo de Subcategoria', hierarquia, 422);

    // 503 de domínio continua visível em produção (CODIGOS_5XX_DE_DOMINIO), sem detalhe do upstream.
    const cep = await http().get(`/v1/cep/${CEP_INDISPONIVEL}`);
    conferir('503 ViaCEP indisponível', cep, 503);
    expect(cep.body.codigo).toBe('SERVICO_CEP_INDISPONIVEL');
    expect(JSON.stringify(cep.body)).not.toContain('127.0.0.1');
  }, 120_000);

  it('o correlationId do erro é o X-Correlation-Id enviado pelo BFF', async () => {
    const correlationId = randomUUID();
    const resposta = await amb.http().get('/v1/conta').set('X-Correlation-Id', correlationId);
    conferir('401 com X-Correlation-Id', resposta, 401);
    expect(resposta.body.correlationId).toBe(correlationId);
  });
});
