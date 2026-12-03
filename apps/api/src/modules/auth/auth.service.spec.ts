import { describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import type { ApiEnv } from '../../config/env.js';
import { AuthService } from './auth.service.js';

const USER_ID = '0194a1b2-c3d4-7e8f-9012-3456789abcde';
const SESSAO_ID = '0194a1b2-c3d4-7e8f-9012-3456789abc01';
const TOKEN_ID = '0194a1b2-c3d4-7e8f-9012-3456789abc02';
const SUCESSOR_ID = '0194a1b2-c3d4-7e8f-9012-3456789abc03';

const ENV: Record<string, unknown> = {
  JWT_SECRET: 'segredo-teste-com-pelo-menos-32-caracteres-1234',
  JWT_ISSUER: 'loja-teste',
  JWT_AUDIENCE: 'loja-api',
  JWT_ACCESS_TTL_SECONDS: 900,
  REFRESH_TOKEN_TTL_DAYS: 7,
  REFRESH_CONCURRENCY_WINDOW_SECONDS: 10,
};

const USUARIO = {
  id: USER_ID,
  papel: 'CLIENTE',
  nome: 'Ana',
  email: 'ana@exemplo.com',
  cpf: '52998224725',
  telefone: '11999999999',
  email_verificado_em: new Date('2026-01-01T00:00:00.000Z'),
  consentimento_marketing: false,
  troca_senha_obrigatoria: false,
  criado_em: new Date('2026-01-01T00:00:00.000Z'),
  senha_hash: '$argon2id$v=19$m=19456,t=2,p=1$invalido',
  ativo: true,
};

type Rota = [RegExp, unknown];
const normal = (sql: string) => sql.replace(/\s+/g, ' ').trim();

function criar(...rotas: Rota[]) {
  const query = jest.fn(async (sql: string, _params?: unknown[]) => {
    const s = normal(sql);
    const encontrada = rotas.find(([re]) => re.test(s));
    return encontrada ? encontrada[1] : [];
  });
  const banco = {
    query,
    transaction: jest.fn(async (fn: (m: { query: typeof query }) => Promise<unknown>) => fn({ query })),
  };
  const config = {
    get: jest.fn((chave: string) => ENV[chave]),
  } as unknown as ConfigService<ApiEnv, true>;
  const service = new AuthService(banco as unknown as DataSource, config);
  const sqls = () => query.mock.calls.map(([s]) => normal(s));
  return { service, query, sqls };
}

const erroDe = async (p: Promise<unknown>) => (await p.catch((e: unknown) => e)) as ProblemaException;

describe('AuthService.login (M1)', () => {
  it('retorna 429 LOGIN_BLOQUEADO imediatamente quando bloqueado, antes de consultar usuário ou rodar argon2', async () => {
    const agora = new Date('2026-06-01T12:00:00.000Z');
    const futuro = new Date('2026-06-01T12:10:00.000Z');
    const { service, sqls } = criar([
      /FROM tentativas_login/,
      [{ falhas: 5, janela_inicio_em: agora, bloqueado_ate: futuro, agora }],
    ]);

    const e = await erroDe(service.login({ email: 'ana@exemplo.com', senha: 'qualquer-senha' }));
    expect(e).toBeInstanceOf(ProblemaException);
    expect([e.getStatus(), e.codigo]).toEqual([429, 'LOGIN_BLOQUEADO']);
    expect(sqls().some((s) => /FROM usuarios/.test(s))).toBe(false);
    expect(sqls().some((s) => /UPDATE tentativas_login/.test(s))).toBe(false);
  });
});

describe('AuthService.renovar (M4 + B1)', () => {
  const tokenBase = {
    id: TOKEN_ID,
    usuario_id: USER_ID,
    sessao_id: SESSAO_ID,
    usado_em: null as Date | null,
    substituido_por_id: null as string | null,
    revogado_em: null as Date | null,
    criado_em: new Date('2026-06-01T10:00:00.000Z'),
  };

  it('seleciona clock_timestamp() AS agora e recusa token expirado segundo o relógio do banco (mesmo no futuro de Date.now)', async () => {
    // Relógio do banco está 1 ano à frente de Date.now(), e o token já expirou nesse relógio
    const agoraBanco = new Date(Date.now() + 365 * 24 * 60 * 60_000);
    const expiraEm = new Date(agoraBanco.getTime() - 1_000); // > Date.now(), mas <= agoraBanco
    const token = { ...tokenBase, expira_em: expiraEm };

    const { service, sqls } = criar(
      [/FROM tokens_renovacao WHERE token_hash = \$1/, [token]],
      [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [USUARIO]],
      [/clock_timestamp\(\) AS agora FROM tokens_renovacao WHERE id = \$1 FOR UPDATE/, [{ ...token, agora: agoraBanco }]],
    );

    const e = await erroDe(service.renovar('refresh-token-valido-123456'));
    expect(e).toBeInstanceOf(ProblemaException);
    expect([e.getStatus(), e.codigo]).toEqual([401, 'TOKEN_RENOVACAO_INVALIDO']);
    expect(sqls().some((s) => /clock_timestamp\(\) AS agora FROM tokens_renovacao WHERE id = \$1 FOR UPDATE/.test(s))).toBe(true);
  });

  it('usa agora do banco na janela de 10 s e aceita reenvio concorrente quando sucessor não foi usado', async () => {
    // Relógio do banco está 1 hora atrás de Date.now(), mas t.usado_em está a apenas 3 s de agoraBanco
    const agoraBanco = new Date(Date.now() - 60 * 60_000);
    const usadoEm = new Date(agoraBanco.getTime() - 3_000);
    const expiraEm = new Date(agoraBanco.getTime() + 60_000);
    const token = { ...tokenBase, expira_em: expiraEm, usado_em: usadoEm, substituido_por_id: SUCESSOR_ID };
    const sucessor = {
      ...tokenBase,
      id: SUCESSOR_ID,
      expira_em: new Date(agoraBanco.getTime() + 120_000),
      usado_em: null,
      revogado_em: null,
      criado_em: usadoEm,
    };

    const { service, sqls } = criar(
      [/FROM tokens_renovacao WHERE token_hash = \$1/, [token]],
      [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [USUARIO]],
      [/clock_timestamp\(\) AS agora FROM tokens_renovacao WHERE id = \$1 FOR UPDATE/, [{ ...token, agora: agoraBanco }]],
      [/FROM tokens_renovacao WHERE id = \$1$/, [sucessor]],
    );

    const sessao = await service.renovar('refresh-token-concorrente-1234');
    expect(sessao.accessToken).toEqual(expect.any(String));
    expect(sessao.refreshTokenExpiraEm).toBe(sucessor.expira_em.toISOString());
    expect(sqls().some((s) => /REUSO_DETECTADO/.test(s))).toBe(false);
  });

  it('revoga com REUSO_DETECTADO se sucessor expirou segundo agora do banco (mesmo > Date.now)', async () => {
    const agoraBanco = new Date(Date.now() + 365 * 24 * 60 * 60_000);
    const usadoEm = new Date(agoraBanco.getTime() - 2_000);
    const token = {
      ...tokenBase,
      expira_em: new Date(agoraBanco.getTime() + 60_000),
      usado_em: usadoEm,
      substituido_por_id: SUCESSOR_ID,
    };
    const sucessor = {
      ...tokenBase,
      id: SUCESSOR_ID,
      expira_em: new Date(agoraBanco.getTime() - 500), // > Date.now(), mas <= agoraBanco
      usado_em: null,
      revogado_em: null,
      criado_em: usadoEm,
    };

    const { service, sqls } = criar(
      [/FROM tokens_renovacao WHERE token_hash = \$1/, [token]],
      [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [USUARIO]],
      [/clock_timestamp\(\) AS agora FROM tokens_renovacao WHERE id = \$1 FOR UPDATE/, [{ ...token, agora: agoraBanco }]],
      [/FROM tokens_renovacao WHERE id = \$1$/, [sucessor]],
    );

    const e = await erroDe(service.renovar('refresh-token-sucessor-expirado'));
    expect([e.getStatus(), e.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(sqls().some((s) => /REUSO_DETECTADO/.test(s))).toBe(true);
  });

  it('revoga toda a sessão com REUSO_DETECTADO se sucessor já tiver sido usado dentro da janela de 10 s (B1)', async () => {
    const agoraBanco = new Date();
    const usadoEm = new Date(agoraBanco.getTime() - 2_000);
    const token = {
      ...tokenBase,
      expira_em: new Date(agoraBanco.getTime() + 60_000),
      usado_em: usadoEm,
      substituido_por_id: SUCESSOR_ID,
    };
    const sucessorJaUsado = {
      ...tokenBase,
      id: SUCESSOR_ID,
      expira_em: new Date(agoraBanco.getTime() + 120_000),
      usado_em: new Date(agoraBanco.getTime() - 1_000), // já foi rotacionado para um terceiro token!
      revogado_em: null,
      criado_em: usadoEm,
    };

    const { service, sqls } = criar(
      [/FROM tokens_renovacao WHERE token_hash = \$1/, [token]],
      [/FROM usuarios WHERE id = \$1 FOR UPDATE/, [USUARIO]],
      [/clock_timestamp\(\) AS agora FROM tokens_renovacao WHERE id = \$1 FOR UPDATE/, [{ ...token, agora: agoraBanco }]],
      [/FROM tokens_renovacao WHERE id = \$1$/, [sucessorJaUsado]],
    );

    const e = await erroDe(service.renovar('refresh-token-cadeia-reusada'));
    expect([e.getStatus(), e.codigo]).toEqual([401, 'SESSAO_REVOGADA']);
    expect(sqls().some((s) => /REUSO_DETECTADO/.test(s))).toBe(true);
  });
});
