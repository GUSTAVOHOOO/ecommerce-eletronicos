import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/app/(auth)/login/actions', () => ({ entrar: vi.fn() }));
vi.mock('@/app/(auth)/trocar-senha-obrigatoria/actions', () => ({ trocarSenha: vi.fn() }));
import { FormularioLogin } from '@/app/(auth)/login/formulario';
import Login from '@/app/(auth)/login/page';
import { FormularioTroca } from '@/app/(auth)/trocar-senha-obrigatoria/formulario';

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

  it('exibe banner positivo em /login?redefinida=1 e links para cadastro e recuperação de senha', async () => {
    render(await Login({ searchParams: Promise.resolve({ redefinida: '1' }) }));
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent(/Senha redefinida com sucesso/i);
    expect(banner.className).toContain('bg-success-soft');
    expect(screen.getByRole('link', { name: /Esqueci minha senha/i })).toHaveAttribute(
      'href',
      '/recuperar-senha',
    );
    expect(screen.getByRole('link', { name: /Criar conta/i })).toHaveAttribute('href', '/cadastro');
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

  it('exibe erro de confirma??o de senha', async () => {
    const user = userEvent.setup();
    render(<FormularioTroca />);
    await user.type(screen.getByLabelText('Nova senha'), 'senha-segura-123');
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'outra-senha-123');
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByText('As senhas não coincidem.')).toBeInTheDocument();
    expect(screen.getByLabelText('Confirmar nova senha')).toHaveFocus();
  });
});
