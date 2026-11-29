import { beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ api: vi.fn(), sessao: vi.fn(), papel: vi.fn(), cookie: vi.fn() }));
vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({})),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: m.api }));
vi.mock('@/lib/cookie', () => ({ lerCookie: m.cookie }));
vi.mock('@/lib/dal', () => ({ verificarSessao: m.sessao, exigirPapel: m.papel }));
import { ApiError } from '@/lib/api-error';
import { alterarSenha } from '@/app/(cliente)/conta/actions';
import { consultarCep, salvarEndereco } from '@/app/(cliente)/enderecos/actions';
const apiError = (status: number, codigo: string, detail = '') =>
  new ApiError({ status, codigo, detail, title: 'Erro', correlationId: 'id' });
beforeEach(() => {
  vi.clearAllMocks();
  m.sessao.mockResolvedValue({ papel: 'CLIENTE' });
  m.papel.mockResolvedValue({ papel: 'CLIENTE' });
  m.cookie.mockReturnValue('token');
});
describe('ações de conta e endereços', () => {
  it('envia a troca de senha sem confirmação e mantém os cookies intactos', async () => {
    m.api.mockResolvedValue({ dados: undefined });
    expect(
      await alterarSenha({
        senhaAtual: 'anterior',
        novaSenha: '12345678',
        confirmacao: '12345678',
      }),
    ).toEqual({ sucesso: true });
    expect(m.api).toHaveBeenCalledWith(
      expect.objectContaining({
        caminho: '/conta/senha',
        corpo: { senhaAtual: 'anterior', novaSenha: '12345678' },
        tokenAcesso: 'token',
      }),
    );
  });
  it('exibe o detalhe da senha recusada no campo da nova senha', async () => {
    m.api.mockRejectedValue(apiError(422, 'SENHA_VAZADA', 'Escolha outra senha.'));
    expect(
      await alterarSenha({
        senhaAtual: 'anterior',
        novaSenha: '12345678',
        confirmacao: '12345678',
      }),
    ).toMatchObject({ errors: { novaSenha: ['Escolha outra senha.'] } });
  });
  it('trata senha atual incorreta sem encerrar sessão', async () => {
    m.api.mockRejectedValue(apiError(401, 'CREDENCIAIS_INVALIDAS'));
    expect(
      await alterarSenha({
        senhaAtual: 'anterior',
        novaSenha: '12345678',
        confirmacao: '12345678',
      }),
    ).toMatchObject({ errors: { senhaAtual: ['Senha atual incorreta.'] } });
  });
  it('autoriza Cliente e libera entrada manual para CEP ausente ou serviço indisponível', async () => {
    m.api
      .mockRejectedValueOnce(apiError(404, 'RECURSO_NAO_ENCONTRADO'))
      .mockRejectedValueOnce(apiError(503, 'SERVICO_CEP_INDISPONIVEL'));
    expect((await consultarCep('01310100')).erro).toMatch(/não encontrado/i);
    expect((await consultarCep('01310100')).erro).toMatch(/manualmente/i);
    expect(m.papel).toHaveBeenCalledWith('CLIENTE', { retorno: '/enderecos' });
    expect((await consultarCep('123')).erro).toMatch(/8 dígitos/i);
    expect(m.api).toHaveBeenCalledTimes(2);
  });
  it('não grava um endereço com dados inválidos', async () => {
    expect(await salvarEndereco({ cep: '123' })).toHaveProperty('errors');
    expect(m.api).not.toHaveBeenCalled();
  });
});
