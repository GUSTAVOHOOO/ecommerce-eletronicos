import { describe, expect, it } from 'vitest';
import { ApiError, ehApiError } from '@/lib/api-error';

describe('ApiError', () => {
  it('preserva todas as propriedades de Problem Details RFC 9457 e estende Error', () => {
    const erro = new ApiError({
      status: 422,
      codigo: 'VALIDACAO_ENTRADA',
      title: 'Dados inválidos',
      detail: 'Corrija os campos destacados antes de continuar.',
      correlationId: '550e8400-e29b-41d4-a716-446655440000',
      erros: [
        {
          campo: 'email',
          ponteiro: '/email',
          mensagem: 'Informe um e-mail válido.',
        },
      ],
      retryAfterSegundos: 30,
      extensoes: {
        tentativasRestantes: 2,
      },
    });

    expect(erro).toBeInstanceOf(Error);
    expect(erro).toBeInstanceOf(ApiError);
    expect(erro.name).toBe('ApiError');
    expect(erro.message).toBe('Corrija os campos destacados antes de continuar.');
    expect(erro.status).toBe(422);
    expect(erro.codigo).toBe('VALIDACAO_ENTRADA');
    expect(erro.title).toBe('Dados inválidos');
    expect(erro.detail).toBe('Corrija os campos destacados antes de continuar.');
    expect(erro.correlationId).toBe('550e8400-e29b-41d4-a716-446655440000');
    expect(erro.erros).toEqual([
      {
        campo: 'email',
        ponteiro: '/email',
        mensagem: 'Informe um e-mail válido.',
      },
    ]);
    expect(erro.retryAfterSegundos).toBe(30);
    expect(erro.extensoes).toEqual({ tentativasRestantes: 2 });
  });

  it('aplica valores padrão para erros, retryAfterSegundos e extensoes quando omitidos', () => {
    const erro = new ApiError({
      status: 404,
      codigo: 'NAO_ENCONTRADO',
      title: 'Recurso não encontrado',
      detail: 'Produto não localizado.',
      correlationId: 'corr-404',
    });

    expect(erro.erros).toEqual([]);
    expect(erro.retryAfterSegundos).toBeUndefined();
    expect(erro.extensoes).toEqual({});
  });

  it('usa title ou status HTTP como fallback de message quando detail estiver vazio', () => {
    const comTitle = new ApiError({
      status: 403,
      codigo: 'ACESSO_NEGADO',
      title: 'Acesso negado',
      detail: '',
      correlationId: 'corr-403',
    });
    expect(comTitle.message).toBe('Acesso negado');

    const semDetailNemTitle = new ApiError({
      status: 503,
      codigo: 'SERVICO_INDISPONIVEL',
      title: '',
      detail: '',
      correlationId: 'corr-503',
    });
    expect(semDetailNemTitle.message).toBe('Erro HTTP 503');
  });
});

describe('ehApiError', () => {
  it('retorna true apenas para instâncias reais de ApiError', () => {
    const erroApi = new ApiError({
      status: 401,
      codigo: 'NAO_AUTENTICADO',
      title: 'Não autenticado',
      detail: 'Token inválido.',
      correlationId: 'corr-401',
    });

    expect(ehApiError(erroApi)).toBe(true);
    expect(ehApiError(new Error('erro comum'))).toBe(false);
    expect(ehApiError(new TypeError('fetch failed'))).toBe(false);
    expect(ehApiError(null)).toBe(false);
    expect(ehApiError(undefined)).toBe(false);
    expect(ehApiError('ApiError')).toBe(false);
    expect(
      ehApiError({
        name: 'ApiError',
        status: 422,
        codigo: 'VALIDACAO_ENTRADA',
        title: 'Erro',
        detail: 'Objeto simples',
        correlationId: 'corr-fake',
      }),
    ).toBe(false);
  });
});
