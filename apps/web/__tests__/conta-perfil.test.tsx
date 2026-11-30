import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';

const mocks = vi.hoisted(() => ({
  verificar: vi.fn(), requisitar: vi.fn(), ler: vi.fn(), revalidatePath: vi.fn(),
  redirect: vi.fn((d: string): never => { throw new Error(`REDIRECT:${d}`); }),
}));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => ({})), headers: vi.fn(async () => new Headers()) }));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/dal', () => ({ verificarSessao: mocks.verificar }));
vi.mock('@/lib/cookie', () => ({ lerCookie: mocks.ler, gravarSessao: vi.fn() }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));

import { atualizarPerfil } from '@/app/(cliente)/conta/actions';
import { PerfilForm } from '@/app/(cliente)/conta/perfil-form';

describe('edição de perfil em /conta', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verificar.mockResolvedValue({ id: 'u1', nome: 'Ana', email: 'ana@example.com' });
    mocks.ler.mockReturnValue('token-servidor');
  });

  it('valida nome e telefone inline antes de chamar a API', async () => {
    const user = userEvent.setup();
    render(<PerfilForm nomeInicial="Ana" telefoneInicial="11987654321" />);
    await user.clear(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'A');
    await user.clear(screen.getByLabelText('Telefone'));
    await user.type(screen.getByLabelText('Telefone'), '123');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    expect(await screen.findByText('Informe um nome com ao menos 2 caracteres.')).toBeInTheDocument();
    expect(screen.getByText('Informe um telefone válido com DDD (10 ou 11 dígitos).')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Telefone')).toHaveAttribute('aria-invalid', 'true');
    expect(mocks.requisitar).not.toHaveBeenCalled();
  });

  it('envia PATCH /conta via lib/api.ts, revalida /conta e exibe confirmação acessível', async () => {
    mocks.requisitar.mockResolvedValueOnce({ dados: {}, status: 200, correlationId: 'cid' });
    const user = userEvent.setup();
    render(<PerfilForm nomeInicial="Ana" telefoneInicial={null} />);
    await user.clear(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'Ana Silva');
    await user.type(screen.getByLabelText('Telefone'), '(11) 98765-4321');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Dados da conta atualizados com sucesso.');
    expect(mocks.verificar).toHaveBeenCalledWith({ retorno: '/conta' });
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({
      metodo: 'patch', caminho: '/conta', corpo: { nome: 'Ana Silva', telefone: '11987654321' },
      tokenAcesso: 'token-servidor', cache: 'no-store',
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/conta');
  });

  it('exibe erro RFC 9457 inline/alert e preserva redirecionamento da DAL', async () => {
    mocks.requisitar.mockRejectedValueOnce(new ApiError({
      codigo: 'VALIDACAO_ENTRADA', status: 400, title: 'Inválido', detail: 'Corrija.',
      correlationId: 'cid', erros: [{ campo: 'telefone', mensagem: 'Telefone inválido no servidor.' }],
    }));
    const user = userEvent.setup();
    render(<PerfilForm nomeInicial="Ana" telefoneInicial="11987654321" />);
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(screen.getByText('Telefone inválido no servidor.')).toBeInTheDocument());
    expect(screen.getByLabelText('Telefone')).toHaveAttribute('aria-invalid', 'true');

    mocks.requisitar.mockRejectedValueOnce(
      new ApiError({ codigo: 'ERRO_INTERNO', status: 500, title: 'Erro', detail: 'stack interna', correlationId: 'cid' }),
    );
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível concluir a operação.');
    expect(alerta.textContent).not.toContain('stack interna');

    mocks.verificar.mockRejectedValueOnce(new Error('REDIRECT:/login?retorno=%2Fconta'));
    await expect(atualizarPerfil({ nome: 'Ana', telefone: '11987654321' })).rejects.toThrow('REDIRECT:/login?retorno=%2Fconta');
  });
});
