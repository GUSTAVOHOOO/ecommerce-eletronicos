import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  requisitar: vi.fn(), lerSessao: vi.fn(), gravarSessao: vi.fn(), apagarSessao: vi.fn(),
  renovarSessao: vi.fn(), revalidatePath: vi.fn(), cookieStore: {},
  redirect: vi.fn((d: string): never => { throw new Error(`REDIRECT:${d}`); }),
}));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => mocks.cookieStore), headers: vi.fn(async () => new Headers()) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
vi.mock('@/lib/cookie', () => ({
  lerSessao: mocks.lerSessao, gravarSessao: mocks.gravarSessao, apagarSessao: mocks.apagarSessao,
}));
vi.mock('@/lib/auth', () => ({ renovarSessao: mocks.renovarSessao }));
import { confirmarEmail, reenviarVerificacao } from '@/app/(auth)/verificar-email/actions';
import { FormularioVerificacao } from '@/app/(auth)/verificar-email/formulario';
import VerificarEmail from '@/app/(auth)/verificar-email/page';

const TOKEN = 'tv_01950000000070008000000000000001_0001';
const problema = (codigo: string, status: number, detail = '', retryAfterSegundos?: number) => new ApiError({ codigo, status, title: codigo, detail, correlationId: 'cid', retryAfterSegundos });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.redirect.mockImplementation((d: string): never => { throw new Error(`REDIRECT:${d}`); });
  mocks.lerSessao.mockReturnValue({ accessToken: 'jwt-acesso-valido', refreshToken: 'refresh-valido-123456' });
});
afterEach(() => vi.useRealTimers());

describe('página /verificar-email', () => {
  it('valida token antes do envio e confirma e-mail via searchParams/formulário', async () => {
    const user = userEvent.setup();
    const { unmount } = render(await VerificarEmail({ searchParams: Promise.resolve({ pendente: '1' }) }));
    expect(screen.getByRole('heading', { name: 'Verificar e-mail' })).toBeInTheDocument();
    expect(screen.getByText('Confirme seu e-mail para liberar a criação de pedidos.').closest('[role="status"]')).toBeInTheDocument();
    expect(screen.getByText('Limite: 1 envio a cada 60 s')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Código de verificação'), 'curto');
    await user.click(screen.getByRole('button', { name: 'Confirmar e-mail' }));
    expect(await screen.findByText('Informe um código de verificação válido.')).toHaveAttribute('role', 'alert');
    expect(mocks.requisitar).not.toHaveBeenCalled();
    unmount();
    mocks.requisitar.mockResolvedValueOnce({ dados: { mensagem: 'E-mail verificado com sucesso.' }, status: 200, correlationId: 'c1' });
    render(await VerificarEmail({ searchParams: Promise.resolve({ token: TOKEN }) }));
    expect(screen.getByLabelText('Código de verificação')).toHaveValue(TOKEN);
    await user.click(screen.getByRole('button', { name: 'Confirmar e-mail' }));
    expect((await screen.findByText('E-mail verificado com sucesso.')).closest('[role="status"]')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para minha conta' })).toHaveAttribute('href', '/conta');
    expect(screen.getByRole('link', { name: 'Voltar à loja' })).toHaveAttribute('href', '/');
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'post', caminho: '/auth/verificacao-email', corpo: { token: TOKEN }, cache: 'no-store' }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/conta');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/checkout');
  });
  it('mapeia erros RFC 9457 (token expirado, já verificado, 429, 401 com renovação e 500)', async () => {
    const spyErro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    mocks.requisitar.mockRejectedValueOnce(problema('TOKEN_EXPIRADO_OU_USADO', 410, 'Expirado'));
    render(<FormularioVerificacao tokenInicial={TOKEN} />);
    await user.click(screen.getByRole('button', { name: 'Confirmar e-mail' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Este link expirou ou já foi utilizado.');
    expect(alerta).toHaveTextContent('Solicite um novo e-mail de verificação abaixo.');
    mocks.requisitar.mockRejectedValueOnce(problema('ERRO_INTERNO', 500, 'SELECT * FROM usuarios'));
    expect(await confirmarEmail({ token: TOKEN })).toEqual({ ok: false, erro: 'Não foi possível concluir a operação. Tente novamente.', tokenExpirado: false });
    expect(spyErro).toHaveBeenCalledWith('[bff]', { acao: 'confirmarEmail', status: 500, codigo: 'ERRO_INTERNO', correlationId: 'cid' });
    spyErro.mockRestore();
    mocks.requisitar.mockRejectedValueOnce(problema('EMAIL_JA_VERIFICADO', 409));
    expect(await reenviarVerificacao()).toEqual({ ok: true, jaVerificado: true, mensagem: 'Seu e-mail já está verificado.' });
    mocks.requisitar.mockRejectedValueOnce(problema('LIMITE_REQUISICOES_EXCEDIDO', 429, '', 45));
    expect(await reenviarVerificacao()).toEqual({ ok: false, erro: 'Muitas solicitações. Aguarde antes de tentar novamente. Aguarde 45 segundos.', aguardarSegundos: 45, exigirLogin: false });
    mocks.lerSessao.mockReturnValueOnce({});
    expect(await reenviarVerificacao()).toEqual({ ok: false, erro: 'Entre na sua conta para solicitar um novo e-mail de verificação.', exigirLogin: true });

    mocks.requisitar
      .mockRejectedValueOnce(problema('NAO_AUTENTICADO', 401))
      .mockResolvedValueOnce({ dados: { mensagem: 'Novo link enviado.' }, status: 202, correlationId: 'c-ok' });
    mocks.renovarSessao.mockResolvedValueOnce({ accessToken: 'jwt-novo', refreshToken: 'refresh-novo-123456' });
    expect(await reenviarVerificacao()).toEqual({ ok: true, mensagem: 'Novo link enviado.' });
    expect(mocks.gravarSessao).toHaveBeenCalledWith(mocks.cookieStore, { accessToken: 'jwt-novo', refreshToken: 'refresh-novo-123456' });

    mocks.requisitar.mockRejectedValueOnce(problema('NAO_AUTENTICADO', 401));
    mocks.renovarSessao.mockRejectedValueOnce(problema('TOKEN_RENOVACAO_INVALIDO', 401));
    await expect(reenviarVerificacao()).rejects.toThrow('REDIRECT:/login?expirou=1&retorno=%2Fverificar-email');
    expect(mocks.apagarSessao).toHaveBeenCalledWith(mocks.cookieStore);
  });
  it('bloqueia reenvio por 60 s com aria-live sem disparar chamadas duplicadas', async () => {
    vi.useFakeTimers();
    mocks.requisitar.mockResolvedValue({ dados: { mensagem: 'Novo link enviado.' }, status: 202, correlationId: 'c2' });
    render(<FormularioVerificacao />);
    const botao = screen.getByRole('button', { name: 'Reenviar e-mail de verificação' });
    await act(async () => { fireEvent.click(botao); fireEvent.click(botao); await vi.advanceTimersByTimeAsync(0); });
    expect(mocks.requisitar).toHaveBeenCalledTimes(1);
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'post', caminho: '/auth/verificacao-email/reenvio', tokenAcesso: 'jwt-acesso-valido', cache: 'no-store' }));
    expect(botao).toBeDisabled();
    expect(botao).toHaveTextContent('Reenviar e-mail em 60 s');
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent(/Novo link enviado\..*Aguarde 60 segundos/);
    fireEvent.click(botao);
    expect(mocks.requisitar).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
    expect(botao).toBeDisabled();
    expect(status).toHaveTextContent('Aguarde 1 segundo');
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(botao).toBeEnabled();
    expect(botao).toHaveTextContent('Reenviar e-mail de verificação');
  });
});
