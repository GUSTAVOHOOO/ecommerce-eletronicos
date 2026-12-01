import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { redefinirSenhaSchema } from '@/lib/schemas/auth';

const mocks = vi.hoisted(() => ({
  requisitar: vi.fn(),
  apagar: vi.fn(),
  redirect: vi.fn((destino: string): never => { throw new Error(`REDIRECT:${destino}`); }),
}));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => ({})), headers: vi.fn(async () => new Headers()) }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
vi.mock('@/lib/cookie', () => ({ apagarSessao: mocks.apagar }));

import { redefinirSenha, solicitarRecuperacao } from '@/app/(auth)/recuperar-senha/actions';
import { FormularioRedefinicao, FormularioSolicitacao } from '@/app/(auth)/recuperar-senha/formulario';
import RecuperarSenha from '@/app/(auth)/recuperar-senha/page';

const TOKEN = 'tr_01950000000070008000000000000001_0001';
const NEUTRA = 'Se houver uma conta ativa para este e-mail, enviaremos as instruções de recuperação.';
const problema = (codigo: string, status: number, detail = '') => new ApiError({ codigo, status, title: codigo, detail, correlationId: 'cid' });
beforeEach(() => vi.clearAllMocks());

describe('página /recuperar-senha', () => {
  it('exibe resposta neutra independente de cadastro e valida e-mail', async () => {
    const user = userEvent.setup();
    render(<FormularioSolicitacao />);
    await user.type(screen.getByLabelText('E-mail'), 'invalido');
    await user.click(screen.getByRole('button', { name: 'Enviar link de recuperação' }));
    expect(await screen.findByText('Informe um e-mail válido.')).toHaveAttribute('role', 'alert');
    expect(mocks.requisitar).not.toHaveBeenCalled();
    mocks.requisitar.mockResolvedValue({ dados: { mensagem: NEUTRA }, status: 202, correlationId: 'c1' });
    await user.clear(screen.getByLabelText('E-mail'));
    await user.type(screen.getByLabelText('E-mail'), 'inexistente@example.com');
    await user.click(screen.getByRole('button', { name: 'Enviar link de recuperação' }));
    expect(await screen.findByRole('status')).toHaveTextContent(NEUTRA);
    expect(await solicitarRecuperacao({ email: 'existe@example.com' })).toEqual({ ok: true, mensagem: NEUTRA });
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({ metodo: 'post', caminho: '/auth/recuperacao-senha', cache: 'no-store' }));
  });
  it('valida política de senha (8..64) e confirmação antes do envio', async () => {
    const user = userEvent.setup();
    expect(redefinirSenhaSchema.safeParse({ token: TOKEN, novaSenha: 'a'.repeat(65), confirmacao: 'a'.repeat(65) }).success).toBe(false);
    render(<FormularioRedefinicao token={TOKEN} />);
    expect(screen.getByText('0 / 8 mínimo (máx. 64)')).toBeInTheDocument();
    const campoNova = screen.getByLabelText('Nova senha');
    await user.type(campoNova, '1234567');
    expect(screen.getByText('7 / 8 mínimo (máx. 64)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mostrar nova senha' }));
    expect(campoNova).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Ocultar nova senha' }));
    expect(campoNova).toHaveAttribute('type', 'password');
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'diferente');
    await user.click(screen.getByRole('button', { name: 'Redefinir senha' }));
    expect(await screen.findByText('A senha deve ter entre 8 e 64 caracteres.')).toHaveAttribute('role', 'alert');
    expect(screen.getByText('As senhas não coincidem.')).toHaveAttribute('role', 'alert');
    expect(mocks.requisitar).not.toHaveBeenCalled();
  });
  it('redefine senha, trata token expirado/vazada/500 e alterna etapas na página', async () => {
    mocks.requisitar.mockResolvedValueOnce({ dados: undefined, status: 204, correlationId: 'c2' });
    await expect(redefinirSenha({ token: TOKEN, novaSenha: 'nova-senha-123', confirmacao: 'nova-senha-123' })).rejects.toThrow('REDIRECT:/login?redefinida=1');
    expect(mocks.apagar).toHaveBeenCalledOnce();
    const user = userEvent.setup();
    mocks.requisitar.mockRejectedValueOnce(problema('TOKEN_EXPIRADO_OU_USADO', 410, 'Expirado'));
    render(<FormularioRedefinicao token={TOKEN} />);
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-123');
    await user.type(screen.getByLabelText('Confirmar nova senha'), 'nova-senha-123');
    await user.click(screen.getByRole('button', { name: 'Redefinir senha' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este link expirou ou já foi utilizado.');
    expect(screen.getByRole('link', { name: 'Solicitar novo link' })).toHaveAttribute('href', '/recuperar-senha');
    expect(screen.getByLabelText('Nova senha')).toHaveValue('nova-senha-123');
    mocks.requisitar.mockRejectedValueOnce(problema('SENHA_VAZADA', 422, 'Senha vazada.'));
    const vazada = await redefinirSenha({ token: TOKEN, novaSenha: 'nova-senha-123', confirmacao: 'nova-senha-123' });
    expect(vazada.errors?.novaSenha).toEqual(['Senha vazada.']);
    expect(JSON.stringify(vazada)).not.toContain('nova-senha-123');
    mocks.requisitar.mockRejectedValueOnce(problema('ERRO_INTERNO', 500, 'SELECT * FROM usuarios'));
    expect(await solicitarRecuperacao({ email: 'a@example.com' })).toEqual({ erro: 'Não foi possível concluir a operação. Tente novamente.' });
    render(await RecuperarSenha({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { name: 'Recuperar senha' })).toBeInTheDocument();
    render(await RecuperarSenha({ searchParams: Promise.resolve({ token: TOKEN }) }));
    expect(screen.getByRole('heading', { name: 'Redefinir senha' })).toBeInTheDocument();
  });
});
