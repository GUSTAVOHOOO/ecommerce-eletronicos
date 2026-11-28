import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  requisitar: vi.fn(),
  get: vi.fn(),
  headers: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock('react', () => ({ cache: (fn: unknown) => fn }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: mocks.get }),
  headers: mocks.headers,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
import { ApiError } from '@/lib/api-error';
import { exigirPapel, obterUsuarioOpcional, verificarSessao } from '@/lib/dal';
const usuario = {
  id: '123e4567-e89b-42d3-a456-426614174000',
  papel: 'CLIENTE',
  nome: 'Ana',
  email: 'ana@example.com',
  cpf: null,
  telefone: null,
  emailVerificado: true,
  consentimentoMarketing: false,
  trocaSenhaObrigatoria: false,
  criadoEm: '2026-01-01T00:00:00Z',
};
function erro(status: number, codigo: string) {
  return new ApiError({ status, codigo, title: '', detail: '', correlationId: 'id' });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.get.mockReturnValue({ value: 'token' });
  mocks.headers.mockResolvedValue(new Headers());
  mocks.requisitar.mockResolvedValue({ dados: usuario });
});
describe('DAL de autenticação', () => {
  it('consulta conta sem cache compartilhado e encaminha headers', async () => {
    expect(await verificarSessao()).toEqual(usuario);
    expect(mocks.requisitar).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: '/conta',
        metodo: 'get',
        cache: 'no-store',
        tokenAcesso: 'token',
        cabecalhosEntrada: expect.any(Headers),
      }),
    );
  });
  it('trata ausência de token como visitante', async () => {
    mocks.get.mockReturnValue(undefined);
    expect(await obterUsuarioOpcional()).toBeNull();
    await expect(verificarSessao({ retorno: '//evil.test' })).rejects.toThrow(
      'REDIRECT:/login?retorno=%2F',
    );
    expect(mocks.requisitar).not.toHaveBeenCalled();
  });
  it('encaminha 401 à limpeza de sessão com retorno validado', async () => {
    mocks.requisitar.mockRejectedValue(erro(401, 'SESSAO_REVOGADA'));
    await expect(verificarSessao({ retorno: '/conta?aba=1' })).rejects.toThrow(
      'REDIRECT:/sessao-expirada?retorno=%2Fconta%3Faba%3D1',
    );
    await expect(verificarSessao({ retorno: '/pedidos/../conta' })).rejects.toThrow(
      'REDIRECT:/sessao-expirada?retorno=%2F',
    );
    await expect(verificarSessao({ retorno: '/\\evil.test' })).rejects.toThrow(
      'REDIRECT:/sessao-expirada?retorno=%2F',
    );
  });
  it('impõe troca de senha e papel, com exceção explícita para a página de troca', async () => {
    mocks.requisitar.mockResolvedValue({ dados: { ...usuario, trocaSenhaObrigatoria: true } });
    await expect(verificarSessao()).rejects.toThrow('REDIRECT:/trocar-senha-obrigatoria');
    await expect(verificarSessao({ permitirTrocaSenhaObrigatoria: true })).resolves.toMatchObject({
      trocaSenhaObrigatoria: true,
    });
    mocks.requisitar.mockResolvedValue({ dados: usuario });
    await expect(exigirPapel('ADMINISTRADOR')).rejects.toThrow('REDIRECT:/acesso-negado');
  });
  it('direciona 403 conhecidos e preserva erros transitórios', async () => {
    mocks.requisitar.mockRejectedValue(erro(403, 'TROCA_SENHA_OBRIGATORIA'));
    await expect(verificarSessao()).rejects.toThrow('REDIRECT:/trocar-senha-obrigatoria');
    mocks.requisitar.mockRejectedValue(erro(403, 'ACESSO_NEGADO'));
    await expect(verificarSessao()).rejects.toThrow('REDIRECT:/acesso-negado');
    const falha = erro(503, 'ERRO_INTERNO');
    mocks.requisitar.mockRejectedValue(falha);
    await expect(verificarSessao()).rejects.toBe(falha);
  });
});
