import { describe, expect, it, jest } from '@jest/globals';
import { EnvInvalidoError, parseEnvApi, parseEnvSeed, validarEnvApi } from './env.js';

function criarEnvValido(sobrescritas: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    NODE_ENV: 'test',
    DATABASE_URL_MIGRATIONS: 'postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce',
    DATABASE_URL_API: 'postgresql://ecommerce_app:ecommerce_app_dev@localhost:5432/ecommerce',
    JWT_SECRET: 'segredo_jwt_de_teste_com_mais_de_32_caracteres_0123456789',
    WEBHOOK_HMAC_SECRET: 'segredo_webhook_de_teste_com_mais_de_32_caracteres_01234',
    BFF_PROXY_SHARED_SECRET: 'segredo_bff_proxy_de_teste_com_mais_de_32_caracteres_012',
    APP_BASE_URL: 'http://localhost:3000',
    SMTP_HOST: 'localhost',
    SMTP_PORT: '1025',
    SMTP_FROM: 'Loja de Eletrônicos <nao-responda@loja-eletronicos.local>',
    STORAGE_DIR: './var/storage/imagens',
    VIACEP_BASE_URL: 'https://viacep.com.br/ws',
    ...sobrescritas,
  };
}

describe('Validação de variáveis de ambiente (src/config/env.ts)', () => {
  it('valida ambiente completo aplicando padrões esperados', () => {
    const env = parseEnvApi(criarEnvValido());

    expect(env.SENHAS_VAZADAS_BASE_URL).toBe('https://api.pwnedpasswords.com');
    expect(env.PORT).toBe(3001);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.JWT_ISSUER).toBe('loja-eletronicos-api');
    expect(env.JWT_AUDIENCE).toBe('loja-eletronicos-bff');
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
    expect(env.REFRESH_CONCURRENCY_WINDOW_SECONDS).toBe(10);
    expect(env.GATEWAY_PROVIDER).toBe('simulador');
    expect(env.WEBHOOK_TOLERANCE_SECONDS).toBe(300);
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.VIACEP_TIMEOUT_MS).toBe(3000);
    expect(env.GATEWAY_SIMULADO_EMITIR_WEBHOOKS).toBe(true);
    expect(env.GATEWAY_SIMULADO_WEBHOOK_URL).toBeUndefined();
  });

  it('aceita desligar a emissão de webhooks do simulador e valida a URL de destino', () => {
    const env = parseEnvApi(
      criarEnvValido({
        GATEWAY_SIMULADO_EMITIR_WEBHOOKS: 'false',
        GATEWAY_SIMULADO_WEBHOOK_URL: 'http://127.0.0.1:4000/v1/webhooks/pagamentos',
      }),
    );
    expect(env.GATEWAY_SIMULADO_EMITIR_WEBHOOKS).toBe(false);
    expect(env.GATEWAY_SIMULADO_WEBHOOK_URL).toBe('http://127.0.0.1:4000/v1/webhooks/pagamentos');
    expect(() => parseEnvApi(criarEnvValido({ GATEWAY_SIMULADO_WEBHOOK_URL: 'nao-e-url' }))).toThrow(EnvInvalidoError);
    expect(() => parseEnvApi(criarEnvValido({ GATEWAY_SIMULADO_EMITIR_WEBHOOKS: 'sim' }))).toThrow(EnvInvalidoError);
  });

  it('falha nomeando a variável ausente (JWT_SECRET)', () => {
    const semJwt = criarEnvValido();
    delete semJwt.JWT_SECRET;

    expect(() => parseEnvApi(semJwt)).toThrow(EnvInvalidoError);

    try {
      parseEnvApi(semJwt);
    } catch (erro) {
      expect(erro).toBeInstanceOf(EnvInvalidoError);
      const envErro = erro as EnvInvalidoError;
      expect(envErro.variaveis.some((item) => item.variavel === 'JWT_SECRET')).toBe(true);
    }
  });

  it('falha quando DATABASE_URL_API e DATABASE_URL_MIGRATIONS usam o mesmo papel PostgreSQL (D-70)', () => {
    const mesmoPapel = criarEnvValido({
      DATABASE_URL_API: 'postgresql://ecommerce_owner:ecommerce_owner_dev@localhost:5432/ecommerce',
    });

    try {
      parseEnvApi(mesmoPapel);
      throw new Error('Era esperado falhar quando os papéis são iguais');
    } catch (erro) {
      expect(erro).toBeInstanceOf(EnvInvalidoError);
      const envErro = erro as EnvInvalidoError;
      expect(envErro.variaveis.some((item) => item.variavel === 'DATABASE_URL_API')).toBe(true);
    }
  });

  it('valida URL de senhas vazadas e exige HTTPS em producao', () => {
    expect(
      parseEnvApi(criarEnvValido({ SENHAS_VAZADAS_BASE_URL: 'http://127.0.0.1:1234' }))
        .SENHAS_VAZADAS_BASE_URL,
    ).toBe('http://127.0.0.1:1234');
    expect(() => parseEnvApi(criarEnvValido({ SENHAS_VAZADAS_BASE_URL: 'ftp://example.com' }))).toThrow(
      /SENHAS_VAZADAS_BASE_URL/,
    );
    expect(() =>
      parseEnvApi(
        criarEnvValido({ NODE_ENV: 'production', SENHAS_VAZADAS_BASE_URL: 'http://localhost:1234' }),
      ),
    ).toThrow(/SENHAS_VAZADAS_BASE_URL/);
  });

  it('falha quando segredo tem menos de 32 caracteres (RNF-SEG-09)', () => {
    const segredoCurto = criarEnvValido({ JWT_SECRET: 'curto_demais' });

    expect(() => parseEnvApi(segredoCurto)).toThrow(/JWT_SECRET/);
  });

  it('encerra processo com código 1 e log JSON nomeando a variável sem vazar valores', () => {
    const semAppBase = criarEnvValido();
    delete semAppBase.APP_BASE_URL;

    const erroConsoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('PROCESS_EXIT_CHAMADO');
    }) as never);

    expect(() => validarEnvApi(semAppBase)).toThrow('PROCESS_EXIT_CHAMADO');
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(erroConsoleSpy).toHaveBeenCalledTimes(1);

    const logBruto = erroConsoleSpy.mock.calls[0]?.[0] as string;
    const log = JSON.parse(logBruto) as {
      nivel: string;
      evento: string;
      app: string;
      variaveis: Array<{ variavel: string; motivo: string }>;
    };

    expect(log.nivel).toBe('fatal');
    expect(log.evento).toBe('ENV_INVALIDO');
    expect(log.app).toBe('api');
    expect(log.variaveis.some((v) => v.variavel === 'APP_BASE_URL')).toBe(true);
    expect(logBruto).not.toContain(String(semAppBase.JWT_SECRET));
  });

  it('exige SEED_ADMIN_EMAIL e SEED_ADMIN_TEMP_PASSWORD (12–64 chars) no schema de seed', () => {
    expect(() => parseEnvSeed(criarEnvValido())).toThrow(/SEED_ADMIN_EMAIL/);

    const validoSeed = parseEnvSeed(
      criarEnvValido({
        SEED_ADMIN_EMAIL: 'admin@loja-eletronicos.local',
        SEED_ADMIN_TEMP_PASSWORD: 'AdminTempDev2026!',
      }),
    );

    expect(validoSeed.SEED_ADMIN_EMAIL).toBe('admin@loja-eletronicos.local');
  });
  it('valida senha de seed por pontos de c\u00f3digo ap\u00f3s NFC', () => {
    for (const senha of ['\u{1F600}'.repeat(64), 'e\u0301'.repeat(64)]) {
      const env = criarEnvValido({
        SEED_ADMIN_EMAIL: 'admin@example.com',
        SEED_ADMIN_TEMP_PASSWORD: senha,
      });
      expect(parseEnvSeed(env).SEED_ADMIN_TEMP_PASSWORD).toBe(senha);
      expect(parseEnvApi(env).SEED_ADMIN_TEMP_PASSWORD).toBe(senha);
    }
    for (const senha of ['\u{1F600}'.repeat(65), 'e\u0301'.repeat(11)]) {
      expect(() =>
        parseEnvSeed(
          criarEnvValido({ SEED_ADMIN_EMAIL: 'admin@example.com', SEED_ADMIN_TEMP_PASSWORD: senha }),
        ),
      ).toThrow(/SEED_ADMIN_TEMP_PASSWORD/);
    }
  });
});
