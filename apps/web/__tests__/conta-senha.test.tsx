import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  verificar: vi.fn(), requisitar: vi.fn(), lerSessao: vi.fn(), gravarSessao: vi.fn(), apagarSessao: vi.fn(),
  renovarSessao: vi.fn(), revalidatePath: vi.fn(), sair: vi.fn(), cookieStore: {},
  redirect: vi.fn((d: string): never => { throw new Error(`REDIRECT:${d}`); }),
}));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => mocks.cookieStore), headers: vi.fn(async () => new Headers()) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/dal', () => ({ verificarSessao: mocks.verificar }));
vi.mock('@/lib/cookie', () => ({
  lerSessao: mocks.lerSessao, gravarSessao: mocks.gravarSessao, apagarSessao: mocks.apagarSessao,
}));
vi.mock('@/lib/auth', () => ({ renovarSessao: mocks.renovarSessao }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
vi.mock('@/lib/sair', () => ({ sair: mocks.sair }));

import { alterarSenha } from '@/app/(cliente)/conta/actions';
import { SenhaForm } from '@/app/(cliente)/conta/senha-form';

async function submeter(user: ReturnType<typeof userEvent.setup>, atual: string, nova: string, conf: string) {
  if (atual) await user.type(screen.getByLabelText('Senha atual'), atual);
  await user.type(screen.getByLabelText('Nova senha'), nova);
  await user.type(screen.getByLabelText('Confirmar nova senha'), conf);
  await user.click(screen.getByRole('button', { name: 'Alterar senha' }));
}

describe('alteração de senha em /conta (D-41)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verificar.mockResolvedValue({ id: 'u1', nome: 'Ana', email: 'ana@example.com', papel: 'CLIENTE' });
    mocks.lerSessao.mockReturnValue({ accessToken: 'token-servidor', refreshToken: 'refresh-servidor-123456' });
  });

  it('valida senha atual, tamanho 8–64 e confirmação antes de chamar a API', async () => {
    const user = userEvent.setup();
    render(<SenhaForm />);
    await submeter(user, '', 'curta', 'diferente');

    expect(await screen.findByText('Informe sua senha atual.')).toBeInTheDocument();
    expect(screen.getByText('A nova senha deve ter entre 8 e 64 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('As senhas não coincidem.')).toBeInTheDocument();
    expect(screen.getByLabelText('Nova senha')).toHaveAttribute('aria-invalid', 'true');
    expect(mocks.requisitar).not.toHaveBeenCalled();
  });

  it('envia PUT /conta/senha mantendo sessão atual sem chamar sair nem redirecionar', async () => {
    mocks.requisitar.mockResolvedValueOnce({ dados: undefined, status: 204, correlationId: 'cid' });
    const user = userEvent.setup();
    render(<SenhaForm />);
    await submeter(user, 'SenhaAntiga123', 'NovaSenhaSegura123', 'NovaSenhaSegura123');

    expect(await screen.findByRole('status')).toHaveTextContent('Senha alterada com sucesso');
    expect(mocks.verificar).toHaveBeenCalledWith({ retorno: '/conta' });
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({
      metodo: 'put', caminho: '/conta/senha', corpo: { senhaAtual: 'SenhaAntiga123', novaSenha: 'NovaSenhaSegura123' },
      tokenAcesso: 'token-servidor', cache: 'no-store',
    }));
    expect(mocks.sair).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/conta');
    expect(screen.getByLabelText('Senha atual')).toHaveValue('');
  });

  it('exibe erro de senha atual incorreta (401) sem limpar campos nem encerrar sessão', async () => {
    mocks.requisitar.mockRejectedValueOnce(new ApiError({
      codigo: 'CREDENCIAIS_INVALIDAS', status: 401, title: 'Senha incorreta', detail: 'Não confere.', correlationId: 'cid',
    }));
    const user = userEvent.setup();
    render(<SenhaForm />);
    await submeter(user, 'SenhaErrada123', 'NovaSenhaSegura123', 'NovaSenhaSegura123');

    expect(await screen.findByText('Senha atual incorreta.')).toBeInTheDocument();
    expect(screen.getByLabelText('Senha atual')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Senha atual')).toHaveValue('SenhaErrada123');
    expect(screen.getByLabelText('Nova senha')).toHaveValue('NovaSenhaSegura123');
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('propaga renovação de cookie, trata erros RFC 9457 e preserva redirects de sessão', async () => {
    const entrada = { senhaAtual: 'SenhaAntiga123', novaSenha: 'NovaSenhaSegura123', confirmacao: 'NovaSenhaSegura123' };
    mocks.requisitar.mockResolvedValueOnce({
      dados: { accessToken: 'novo-acesso', refreshToken: 'novo-refresh' }, status: 200, correlationId: 'cid',
    });
    expect((await alterarSenha(entrada)).ok).toBe(true);
    expect(mocks.gravarSessao).toHaveBeenCalledWith(mocks.cookieStore, { accessToken: 'novo-acesso', refreshToken: 'novo-refresh' });

    mocks.requisitar.mockRejectedValueOnce(new ApiError({
      codigo: 'SENHA_VAZADA', status: 422, title: 'Vazada', detail: 'Escolha outra senha.', correlationId: 'cid',
    }));
    expect(await alterarSenha(entrada)).toEqual({ ok: false, erro: undefined, errors: { novaSenha: ['Escolha outra senha.'] } });

    const spyErro = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.requisitar.mockRejectedValueOnce(new ApiError({
      codigo: 'ERRO_INTERNO', status: 500, title: 'Erro', detail: 'stack interna', correlationId: 'cid-500',
    }));
    const user = userEvent.setup();
    render(<SenhaForm />);
    await submeter(user, 'SenhaAntiga123', 'NovaSenhaSegura123', 'NovaSenhaSegura123');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível concluir a operação.'));
    expect(screen.getByRole('alert').textContent).not.toContain('stack interna');
    expect(spyErro).toHaveBeenCalledWith('[bff]', { acao: 'alterarSenha', status: 500, codigo: 'ERRO_INTERNO', correlationId: 'cid-500' });
    spyErro.mockRestore();

    mocks.requisitar
      .mockRejectedValueOnce(new ApiError({ codigo: 'NAO_AUTENTICADO', status: 401, title: 'Expirada', detail: 'Token inválido.', correlationId: 'cid' }))
      .mockResolvedValueOnce({ dados: undefined, status: 204, correlationId: 'cid-2' });
    mocks.renovarSessao.mockResolvedValueOnce({ accessToken: 'jwt-novo', refreshToken: 'refresh-novo-123456' });
    expect((await alterarSenha(entrada)).ok).toBe(true);
    expect(mocks.gravarSessao).toHaveBeenCalledWith(mocks.cookieStore, { accessToken: 'jwt-novo', refreshToken: 'refresh-novo-123456' });

    mocks.requisitar.mockRejectedValueOnce(new ApiError({
      codigo: 'NAO_AUTENTICADO', status: 401, title: 'Expirada', detail: 'Token inválido.', correlationId: 'cid',
    }));
    mocks.renovarSessao.mockRejectedValueOnce(new ApiError({
      codigo: 'TOKEN_RENOVACAO_INVALIDO', status: 401, title: 'Inválido', detail: 'Expirado.', correlationId: 'cid-r',
    }));
    await expect(alterarSenha(entrada)).rejects.toThrow('REDIRECT:/login?expirou=1&retorno=%2Fconta');
    expect(mocks.apagarSessao).toHaveBeenCalledWith(mocks.cookieStore);
  });

  it('alterna visibilidade dos campos de senha com botão acessível e link de recuperação', async () => {
    const user = userEvent.setup();
    render(<SenhaForm />);
    const campoAtual = screen.getByLabelText('Senha atual');
    expect(campoAtual).toHaveAttribute('type', 'password');
    const botaoMostrar = screen.getByRole('button', { name: 'Mostrar senha atual' });
    expect(botaoMostrar).toHaveAttribute('aria-pressed', 'false');
    await user.click(botaoMostrar);
    expect(campoAtual).toHaveAttribute('type', 'text');
    const botaoOcultar = screen.getByRole('button', { name: 'Ocultar senha atual' });
    expect(botaoOcultar).toHaveAttribute('aria-pressed', 'true');
    await user.click(botaoOcultar);
    expect(campoAtual).toHaveAttribute('type', 'password');
    expect(screen.getByRole('link', { name: 'Esqueci minha senha' })).toHaveAttribute('href', '/recuperar-senha');
  });

  it('exige 12 a 64 caracteres para ADMINISTRADOR e OPERADOR_LOGISTICO no cliente e no servidor (RN-CON-03)', async () => {
    for (const papel of ['ADMINISTRADOR', 'OPERADOR_LOGISTICO'] as const) {
      mocks.verificar.mockResolvedValue({
        id: 'u-int',
        nome: 'Interno',
        email: 'interno@example.com',
        papel,
      });
      const user = userEvent.setup();
      const { unmount } = render(<SenhaForm papel={papel} />);
      expect(screen.getByText('Use de 12 a 64 caracteres.')).toBeInTheDocument();

      await submeter(user, 'SenhaAtual123!', '12345678901', '12345678901');
      expect(
        await screen.findByText('A nova senha deve ter entre 12 e 64 caracteres.'),
      ).toBeInTheDocument();
      expect(mocks.requisitar).not.toHaveBeenCalled();
      unmount();

      const falhaServidor = await alterarSenha({
        senhaAtual: 'SenhaAtual123!',
        novaSenha: '12345678901',
        confirmacao: '12345678901',
      });
      expect(falhaServidor).toEqual({
        ok: false,
        errors: { novaSenha: ['A nova senha deve ter entre 12 e 64 caracteres.'] },
      });
      expect(mocks.requisitar).not.toHaveBeenCalled();

      mocks.requisitar.mockResolvedValueOnce({ dados: undefined, status: 204, correlationId: 'cid' });
      const sucessoServidor = await alterarSenha({
        senhaAtual: 'SenhaAtual123!',
        novaSenha: '123456789012',
        confirmacao: '123456789012',
      });
      expect(sucessoServidor.ok).toBe(true);
      expect(mocks.requisitar).toHaveBeenCalledTimes(1);
      mocks.requisitar.mockClear();
    }
  });
});
