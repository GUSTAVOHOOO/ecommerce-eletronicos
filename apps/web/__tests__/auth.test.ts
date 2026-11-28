import { beforeEach, describe, expect, it, vi } from 'vitest';
const { requisitar } = vi.hoisted(() => ({ requisitar: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: requisitar }));
import { autenticarUsuario, renovarSessao, encerrarSessao } from '@/lib/auth';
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
const sessao = {
  usuario,
  accessToken: 'access',
  refreshToken: 'refresh',
  accessTokenExpiraEm: '2026-01-01T00:15:00Z',
  refreshTokenExpiraEm: '2026-01-08T00:00:00Z',
};
beforeEach(() => requisitar.mockReset());
describe('auth', () => {
  it('valida retorno e encaminha headers na autenticação e renovação', async () => {
    requisitar.mockResolvedValue({ dados: sessao });
    const headers = new Headers({ 'x-ingress-client-ip': '127.0.0.1' });
    expect(await autenticarUsuario({ email: 'ana@example.com', senha: 'senha' }, headers)).toEqual(
      sessao,
    );
    expect(requisitar).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: '/auth/login',
        cache: 'no-store',
        cabecalhosEntrada: headers,
      }),
    );
    await renovarSessao('x'.repeat(16), headers);
    expect(requisitar).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: '/auth/renovacao',
        corpo: { refreshToken: 'x'.repeat(16) },
        cabecalhosEntrada: headers,
      }),
    );
    requisitar.mockResolvedValue({
      dados: { ...sessao, usuario: { ...usuario, papel: 'DESCONHECIDO' } },
    });
    await expect(
      autenticarUsuario({ email: 'ana@example.com', senha: 'senha' }),
    ).rejects.toThrow();
  });
  it('envia os dois tokens ao logout com no-store', async () => {
    requisitar.mockResolvedValue({ dados: undefined });
    await encerrarSessao('x'.repeat(16), 'access');
    expect(requisitar).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: '/auth/logout',
        tokenAcesso: 'access',
        cache: 'no-store',
      }),
    );
  });
});
