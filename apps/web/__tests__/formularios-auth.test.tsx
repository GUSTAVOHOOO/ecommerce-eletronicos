import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ entrar: vi.fn() }));
vi.mock('@/app/(auth)/login/actions', () => ({ entrar: mocks.entrar }));
vi.mock('@/app/(auth)/trocar-senha-obrigatoria/actions', () => ({ trocarSenha: vi.fn() }));
import LayoutAuth from '@/app/(auth)/layout';
import { FormularioLogin } from '@/app/(auth)/login/formulario';
import Login from '@/app/(auth)/login/page';
import { FormularioTroca } from '@/app/(auth)/trocar-senha-obrigatoria/formulario';

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.tema;
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
});

describe('formulários de autenticação', () => {
  it('valida, anuncia erros com role="alert" e dá foco ao primeiro campo inválido ao enviar pelo teclado', async () => {
    const user = userEvent.setup();
    render(<FormularioLogin />);
    await user.tab();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByLabelText('E-mail')).toHaveFocus());
    const erroEmail = screen.getByText('Informe um e-mail válido.');
    const erroSenha = screen.getByText('Informe sua senha.');
    expect(erroEmail).toHaveAttribute('role', 'alert');
    expect(erroSenha).toHaveAttribute('role', 'alert');
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-describedby', 'email-erro');
    expect(screen.getByLabelText('Senha')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Senha')).toHaveAttribute('aria-describedby', 'senha-erro');
  });

  it('alterna visibilidade da senha e exibe erro genérico retornado pela Server Action', async () => {
    const user = userEvent.setup();
    mocks.entrar.mockResolvedValueOnce({ erro: 'E-mail ou senha incorretos.' });
    render(<FormularioLogin />);
    const senha = screen.getByLabelText('Senha');
    expect(senha).toHaveAttribute('type', 'password');
    const alternar = screen.getByRole('button', { name: 'Mostrar senha' });
    expect(alternar).toHaveAttribute('aria-pressed', 'false');
    await user.click(alternar);
    expect(senha).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar senha' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(senha).toHaveAttribute('type', 'password');

    await user.type(screen.getByLabelText('E-mail'), 'cliente@exemplo.com');
    await user.type(senha, 'senha-errada');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
  });

  it('exibe banners de ?redefinida=1 e ?expirou=1 e links para cadastro e recuperação de senha', async () => {
    const { unmount } = render(await Login({ searchParams: Promise.resolve({ redefinida: '1' }) }));
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent(/Senha redefinida com sucesso/i);
    expect(banner.className).toContain('bg-success-soft');
    expect(screen.getByRole('link', { name: /Esqueci minha senha/i })).toHaveAttribute(
      'href',
      '/recuperar-senha',
    );
    expect(screen.getByRole('link', { name: /Criar conta/i })).toHaveAttribute('href', '/cadastro');
    unmount();

    render(await Login({ searchParams: Promise.resolve({ expirou: '1' }) }));
    const alertaExpirou = screen.getByRole('status');
    expect(alertaExpirou).toHaveTextContent(/Sua sessão expirou/i);
    expect(alertaExpirou.className).toContain('bg-warning-soft');
  });

  it('omite banner de redefinição quando ?redefinida não é 1 mas mantém links de navegação', async () => {
    render(await Login({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Esqueci minha senha/i })).toHaveAttribute(
      'href',
      '/recuperar-senha',
    );
    expect(screen.getByRole('link', { name: /Criar conta/i })).toHaveAttribute('href', '/cadastro');
  });

  it('renderiza a moldura compartilhada de autenticação com painel lateral e alternador de tema', () => {
    render(
      <LayoutAuth>
        <h1>Entrar</h1>
      </LayoutAuth>,
    );
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'conteudo');
    expect(screen.getByRole('complementary', { name: /segurança e garantias/i })).toBeInTheDocument();
    expect(screen.getByText('Seu carrinho preservado')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Tema' })).toBeInTheDocument();
  });

  it('exibe erro de confirmação de senha, contador 12-64 e alternador de visibilidade', async () => {
    const user = userEvent.setup();
    render(<FormularioTroca />);
    expect(screen.getByText('0 / 12 mínimo (máx. 64)')).toBeInTheDocument();
    const campoNova = screen.getByLabelText('Nova senha');
    await user.type(campoNova, 'senha-segura-123');
    expect(screen.getByText('16 / 12 mínimo (máx. 64)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mostrar nova senha' }));
    expect(campoNova).toHaveAttribute('type', 'text');
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'outra-senha-123');
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByText('As senhas não coincidem.')).toHaveAttribute('role', 'alert');
    expect(screen.getByLabelText('Confirmar nova senha')).toHaveFocus();
  });
});
