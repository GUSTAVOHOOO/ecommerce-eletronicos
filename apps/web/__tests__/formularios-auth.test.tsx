import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/app/(auth)/login/actions', () => ({ entrar: vi.fn() }));
vi.mock('@/app/(auth)/trocar-senha-obrigatoria/actions', () => ({ trocarSenha: vi.fn() }));
import { FormularioLogin } from '@/app/(auth)/login/formulario';
import { FormularioTroca } from '@/app/(auth)/trocar-senha-obrigatoria/formulario';

describe('formulários de autenticação', () => {
  it('valida e dá foco ao primeiro campo inválido ao enviar pelo teclado', async () => {
    const user = userEvent.setup();
    render(<FormularioLogin />);
    await user.tab();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByLabelText('E-mail')).toHaveFocus());
    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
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
