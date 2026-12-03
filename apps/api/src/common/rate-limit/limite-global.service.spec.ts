import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { ApiEnv } from '../../config/env.js';
import { CarrinhoController } from '../../modules/carrinho/carrinho.controller.js';
import { CriacaoPedidoController } from '../../modules/pedidos/criacao-pedido.controller.js';
import { RevisaoPedidoController } from '../../modules/pedidos/revisao-pedido.controller.js';
import type { SessaoAutenticada } from '../auth/acesso.js';
import { ProblemaException } from '../errors/problema.exception.js';
import { LimiteGlobalService } from './limite-global.service.js';
import { LIMITE_TAXA } from './limite-taxa.decorator.js';

const SEGREDO_PROXY = 'segredo-proxy-teste-com-32-bytes-minimo!!';
const sessao = (usuarioId: string): SessaoAutenticada => ({
  usuarioId,
  sessaoId: `sessao-${usuarioId}`,
  papel: 'CLIENTE',
  trocaSenhaObrigatoria: false,
});

/** Storage em memória com a mesma semântica de janela móvel do ThrottlerStorageService (sem importar CJS/ESM cycle no Jest). */
function criarStorageFake(): ThrottlerStorage {
  const hitsPorChave = new Map<string, number[]>();
  return {
    async increment(key, ttl, limit, _blockDuration, throttlerName) {
      const agora = Date.now();
      const bucket = `${throttlerName}:${key}`;
      const ativos = (hitsPorChave.get(bucket) ?? []).filter((expira) => expira > agora);
      const isBlocked = ativos.length >= limit;
      if (!isBlocked) ativos.push(agora + ttl);
      hitsPorChave.set(bucket, ativos);
      const maisAntigo = ativos.length ? Math.min(...ativos) : agora + ttl;
      const timeToExpire = Math.ceil((maisAntigo - agora) / 1000);
      return {
        totalHits: ativos.length + (isBlocked ? 1 : 0),
        timeToExpire,
        isBlocked,
        timeToBlockExpire: isBlocked ? timeToExpire : 0,
      };
    },
  };
}

function fixture() {
  const storage = criarStorageFake();
  const config = {
    get: (chave: string) => (chave === 'BFF_PROXY_SHARED_SECRET' ? SEGREDO_PROXY : undefined),
  } as unknown as ConfigService<ApiEnv, true>;
  const service = new LimiteGlobalService(storage, config);
  const criarReq = (opcoes: {
    ip?: string;
    headers?: Record<string, string>;
    query?: Record<string, unknown>;
    body?: Record<string, unknown>;
  } = {}) =>
    ({
      socket: { remoteAddress: opcoes.ip ?? '127.0.0.1' },
      headers: opcoes.headers ?? {},
      query: opcoes.query ?? {},
      body: opcoes.body ?? {},
    }) as unknown as Request;
  const criarRes = () => {
    const headers: Record<string, string> = {};
    const res = {
      setHeader: jest.fn((nome: string, valor: string) => {
        headers[nome] = valor;
      }),
    } as unknown as Response;
    return { res, headers };
  };
  return { storage, service, criarReq, criarRes };
}

describe('LimiteGlobalService e limites específicos D-52 (C1)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('aplica limite de 10/min para cupom em GET /v1/carrinho (visitante por IP, respeitando proxy confiável)', async () => {
    const f = fixture();

    // Sem cupomCodigo não consome o bucket de cupom
    for (let i = 0; i < 15; i++) {
      await f.service.verificarEspecifico('CUPOM_QUERY', f.criarReq({ ip: '198.51.100.10' }), f.criarRes().res);
    }

    // Com cupomCodigo: 10 passam, 11a bloqueia com 429 + Retry-After
    for (let i = 0; i < 10; i++) {
      await f.service.verificarEspecifico(
        'CUPOM_QUERY',
        f.criarReq({ ip: '198.51.100.10', query: { cupomCodigo: 'PROMO10' } }),
        f.criarRes().res,
      );
    }
    const { res, headers } = f.criarRes();
    await expect(
      f.service.verificarEspecifico(
        'CUPOM_QUERY',
        f.criarReq({ ip: '198.51.100.10', query: { cupomCodigo: 'PROMO10' } }),
        res,
      ),
    ).rejects.toMatchObject({ status: 429, codigo: 'LIMITE_REQUISICOES_EXCEDIDO' });
    expect(Number(headers['Retry-After'])).toBeGreaterThanOrEqual(1);

    // X-Forwarded-For sem segredo válido é ignorado (continua bloqueado no IP do socket)
    await expect(
      f.service.verificarEspecifico(
        'CUPOM_QUERY',
        f.criarReq({
          ip: '198.51.100.10',
          headers: { 'x-forwarded-for': '203.0.113.5', 'x-bff-proxy-secret': 'errado' },
          query: { cupomCodigo: 'PROMO10' },
        }),
        f.criarRes().res,
      ),
    ).rejects.toMatchObject({ status: 429, codigo: 'LIMITE_REQUISICOES_EXCEDIDO' });

    // Com segredo válido do BFF, usa o IP encaminhado (bucket diferente)
    await expect(
      f.service.verificarEspecifico(
        'CUPOM_QUERY',
        f.criarReq({
          ip: '198.51.100.10',
          headers: { 'x-forwarded-for': '203.0.113.5', 'x-bff-proxy-secret': SEGREDO_PROXY },
          query: { cupomCodigo: 'PROMO10' },
        }),
        f.criarRes().res,
      ),
    ).resolves.toBeUndefined();

    // Bucket global do mesmo IP continua independente e liberado
    await expect(
      f.service.verificar(f.criarReq({ ip: '198.51.100.10' }), f.criarRes().res),
    ).resolves.toBeUndefined();
  });

  it('compartilha o limite de 10/min de cupom por usuarioId entre GET /v1/carrinho e POST /v1/pedidos/revisao', async () => {
    const f = fixture();
    const cliente = sessao('usuario-1');
    const outro = sessao('usuario-2');

    // Revisão sem cupomCodigo não consome o bucket de cupom
    for (let i = 0; i < 12; i++) {
      await f.service.verificarEspecifico('CUPOM_BODY', f.criarReq({ body: { formaPagamento: 'PIX' } }), f.criarRes().res, cliente);
    }

    // 6 em GET /v1/carrinho + 4 em POST /v1/pedidos/revisao = 10 permitidas
    for (let i = 0; i < 6; i++) {
      await f.service.verificarEspecifico('CUPOM_QUERY', f.criarReq({ query: { cupomCodigo: 'DESC' } }), f.criarRes().res, cliente);
    }
    for (let i = 0; i < 4; i++) {
      await f.service.verificarEspecifico('CUPOM_BODY', f.criarReq({ body: { cupomCodigo: 'DESC' } }), f.criarRes().res, cliente);
    }

    // 11a em revisão bloqueia com 429 + Retry-After
    const { res, headers } = f.criarRes();
    await expect(
      f.service.verificarEspecifico('CUPOM_BODY', f.criarReq({ body: { cupomCodigo: 'DESC' } }), res, cliente),
    ).rejects.toMatchObject({ status: 429, codigo: 'LIMITE_REQUISICOES_EXCEDIDO' });
    expect(Number(headers['Retry-After'])).toBeGreaterThanOrEqual(1);

    // Outro usuário não é afetado
    await expect(
      f.service.verificarEspecifico('CUPOM_BODY', f.criarReq({ body: { cupomCodigo: 'DESC' } }), f.criarRes().res, outro),
    ).resolves.toBeUndefined();
  });

  it('aplica limite de 10/min por usuarioId para criação de Pedido, separado do global e de cupom, e libera após 60s', async () => {
    const f = fixture();
    const agora = Date.now();
    const relogio = jest.spyOn(Date, 'now').mockReturnValue(agora);
    const cliente = sessao('usuario-ped');
    const outro = sessao('usuario-ped-2');

    for (let i = 0; i < 10; i++) {
      await f.service.verificarEspecifico('CRIAR_PEDIDO', f.criarReq(), f.criarRes().res, cliente);
    }
    const { res, headers } = f.criarRes();
    const erro = await f.service
      .verificarEspecifico('CRIAR_PEDIDO', f.criarReq(), res, cliente)
      .then(() => null, (e: unknown) => e);
    expect(erro).toBeInstanceOf(ProblemaException);
    expect(erro).toMatchObject({ status: 429, codigo: 'LIMITE_REQUISICOES_EXCEDIDO' });
    expect(headers['Retry-After']).toBe('60');

    // Bucket de cupom e global do mesmo usuário continuam independentes
    await expect(
      f.service.verificarEspecifico('CUPOM_BODY', f.criarReq({ body: { cupomCodigo: 'X' } }), f.criarRes().res, cliente),
    ).resolves.toBeUndefined();
    await expect(f.service.verificar(f.criarReq(), f.criarRes().res, cliente)).resolves.toBeUndefined();
    // Outro usuário não é afetado
    await expect(
      f.service.verificarEspecifico('CRIAR_PEDIDO', f.criarReq(), f.criarRes().res, outro),
    ).resolves.toBeUndefined();

    // Após 60s, janela expira e libera
    relogio.mockReturnValue(agora + 60_000);
    await expect(
      f.service.verificarEspecifico('CRIAR_PEDIDO', f.criarReq(), f.criarRes().res, cliente),
    ).resolves.toBeUndefined();
  });

  it('decora as rotas de carrinho, revisão e criação de pedido com os escopos D-52 corretos', () => {
    expect(Reflect.getMetadata(LIMITE_TAXA, CarrinhoController.prototype.obter)).toBe('CUPOM_QUERY');
    expect(Reflect.getMetadata(LIMITE_TAXA, RevisaoPedidoController.prototype.revisar)).toBe('CUPOM_BODY');
    expect(Reflect.getMetadata(LIMITE_TAXA, CriacaoPedidoController.prototype.criar)).toBe('CRIAR_PEDIDO');
  });
});
