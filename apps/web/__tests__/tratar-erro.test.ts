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

  it('mapeia 401 para sessão expirada com retorno validado', () => {
    expect(() => tratarErroDeLeitura(apiError(401), '/conta?aba=pedidos')).toThrow(
      'NEXT_REDIRECT:/sessao-expirada?retorno=%2Fconta%3Faba%3Dpedidos',
    );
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
    expect(() => tratarErroDeLeitura(apiError(404))).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalledOnce();
  });

  it('relança falhas de servidor para o error.tsx', () => {
    const erro = apiError(503);
    expect(() => tratarErroDeLeitura(erro)).toThrow(erro);
  });
});
