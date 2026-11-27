import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErroAmbienteInvalido, validarEnvWeb } from '@/lib/env';

const ENV_VALIDO: Record<string, string> = {
  NODE_ENV: 'development',
  API_BASE_URL: 'http://localhost:3001/v1',
  APP_BASE_URL: 'http://localhost:3000',
  COOKIE_SECRET: 'dev_cookie_secret_nao_usar_em_producao_0123456789abcdef0123456789abcdef',
  BFF_PROXY_SHARED_SECRET:
    'dev_bff_proxy_secret_nao_usar_em_producao_abcdef0123456789abcdef01234567',
  SSE_MOCK_ENABLED: 'false',
  NEXT_PUBLIC_APP_NAME: 'Loja de Eletrônicos',
};

describe('lib/env.ts — validação de ambiente do BFF', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('valida ambiente completo e converte SSE_MOCK_ENABLED para booleano', () => {
    const env = validarEnvWeb(ENV_VALIDO, { encerrarProcesso: false });

    expect(env.API_BASE_URL).toBe('http://localhost:3001/v1');
    expect(env.APP_BASE_URL).toBe('http://localhost:3000');
    expect(env.SSE_MOCK_ENABLED).toBe(false);
    expect(env.NEXT_PUBLIC_APP_NAME).toBe('Loja de Eletrônicos');
  });

  it('falha nomeando a variável ausente sem vazar valores de segredos no log', () => {
    const erroConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { API_BASE_URL: _removida, ...semApiBase } = ENV_VALIDO;
    void _removida;

    expect(() => validarEnvWeb(semApiBase, { encerrarProcesso: false })).toThrowError(
      ErroAmbienteInvalido,
    );

    const saidaLog = String(erroConsole.mock.calls[0]?.[0] ?? '');
    expect(saidaLog).toContain('API_BASE_URL');
    expect(saidaLog).not.toContain(ENV_VALIDO.COOKIE_SECRET);
  });

  it('rejeita NEXT_PUBLIC_API_URL conforme API-08 e ADR-0002', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      validarEnvWeb(
        {
          ...ENV_VALIDO,
          NEXT_PUBLIC_API_URL: 'http://localhost:3001/v1',
        },
        { encerrarProcesso: false },
      );
      expect.unreachable('Deveria ter rejeitado NEXT_PUBLIC_API_URL');
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroAmbienteInvalido);
      const variaveis = (erro as ErroAmbienteInvalido).variaveis.map((item) => item.variavel);
      expect(variaveis).toContain('NEXT_PUBLIC_API_URL');
    }
  });

  it('rejeita SSE_MOCK_ENABLED=true em produção', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      validarEnvWeb(
        {
          ...ENV_VALIDO,
          NODE_ENV: 'production',
          SSE_MOCK_ENABLED: 'true',
        },
        { encerrarProcesso: false },
      );
      expect.unreachable('Deveria ter rejeitado SSE_MOCK_ENABLED=true em produção');
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroAmbienteInvalido);
      const variaveis = (erro as ErroAmbienteInvalido).variaveis.map((item) => item.variavel);
      expect(variaveis).toContain('SSE_MOCK_ENABLED');
    }
  });
});
