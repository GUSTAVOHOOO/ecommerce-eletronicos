import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const { notFound, redirect } = vi.hoisted(() => ({
  notFound: vi.fn((): never => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  redirect: vi.fn((destino: string): never => {
    throw new Error(`NEXT_REDIRECT:${destino}`);
  }),
}));

vi.mock('next/navigation', () => ({ notFound, redirect }));

import { tratarErroDeLeitura } from '@/lib/tratar-erro';

function apiError(status: number, codigo = 'ERRO_INTERNO') {
  return new ApiError({
    status,
    codigo,
    title: 'Erro',
    detail: 'Mensagem técnica',
    correlationId: 'correlation-id',
  });
}

describe('tratarErroDeLeitura', () => {
  beforeEach(() => {
    notFound.mockClear();
    redirect.mockClear();
  });

  it('mapeia 401 para sessão expirada com retorno validado e sanitiza retornos inseguros', () => {
    expect(() => tratarErroDeLeitura(apiError(401), '/conta?aba=pedidos')).toThrow(
      'NEXT_REDIRECT:/sessao-expirada?retorno=%2Fconta%3Faba%3Dpedidos',
    );
    for (const inseguro of [undefined, '//evil.example', 'https://evil.example/x', '/a/../b']) {
      expect(() => tratarErroDeLeitura(apiError(401, 'NAO_AUTENTICADO'), inseguro)).toThrow(
        'NEXT_REDIRECT:/sessao-expirada?retorno=%2F',
      );
    }
  });

  it('mapeia 403 por código do contrato e 404 para notFound', () => {
    expect(() => tratarErroDeLeitura(apiError(403, 'TROCA_SENHA_OBRIGATORIA'))).toThrow(
      'NEXT_REDIRECT:/trocar-senha-obrigatoria',
    );
    expect(() => tratarErroDeLeitura(apiError(403, 'EMAIL_NAO_VERIFICADO'))).toThrow(
      'NEXT_REDIRECT:/verificar-email?pendente=1',
    );
    expect(() => tratarErroDeLeitura(apiError(403, 'ACESSO_NEGADO'))).toThrow(
      'NEXT_REDIRECT:/acesso-negado',
    );
    expect(() => tratarErroDeLeitura(apiError(403, 'CODIGO_NAO_MAPEADO'))).toThrow(
      'NEXT_REDIRECT:/acesso-negado',
    );
    expect(() => tratarErroDeLeitura(apiError(404, 'RECURSO_NAO_ENCONTRADO'))).toThrow(
      'NEXT_NOT_FOUND',
    );
    expect(notFound).toHaveBeenCalledOnce();
  });

  it('relança falhas restantes da API e erros genéricos para o error.tsx', () => {
    for (const falha of [apiError(400), apiError(409), apiError(429), apiError(503), new Error('rede')]) {
      expect(() => tratarErroDeLeitura(falha)).toThrow(falha);
    }
  });
});
