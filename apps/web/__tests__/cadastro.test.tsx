import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { cadastroSchema, cpfValido } from '@/lib/schemas/auth';

const mocks = vi.hoisted(() => ({
  requisitar: vi.fn(),
  gravar: vi.fn(),
  redirect: vi.fn((destino: string): never => { throw new Error(`REDIRECT:${destino}`); }),
}));
vi.mock('next/headers', () => ({ cookies: vi.fn(async () => ({})), headers: vi.fn(async () => new Headers()) }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('@/lib/api', () => ({ requisitarApi: mocks.requisitar }));
vi.mock('@/lib/cookie', () => ({ gravarSessao: mocks.gravar }));
vi.mock('@/lib/carrinho', () => ({ unirCarrinhoVisitante: vi.fn(async () => ({ unido: false, mudou: false, avisos: [] })) }));

import { cadastrar } from '@/app/(auth)/cadastro/actions';
import { FormularioCadastro } from '@/app/(auth)/cadastro/formulario';

const valido = { nome: 'Ana Silva', cpf: '529.982.247-25', email: 'ana@example.com', telefone: '(11) 99999-8888', senha: 'senha-segura-123' };
const sessaoValida = {
  usuario: { id: '01950000-0000-7000-8000-000000000001', papel: 'CLIENTE', nome: 'Ana Silva', email: 'ana@example.com', cpf: '52998224725', telefone: '11999998888', emailVerificado: false, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-11-29T20:00:00Z' },
  accessToken: 'tok', accessTokenExpiraEm: '2026-11-29T20:15:00Z', refreshToken: 'refresh-token-123456', refreshTokenExpiraEm: '2026-12-06T20:00:00Z',
};
async function preencher(user: ReturnType<typeof userEvent.setup>, dados = valido) {
  await user.type(screen.getByLabelText('Nome completo'), dados.nome);
  await user.type(screen.getByLabelText('CPF'), dados.cpf);
  await user.type(screen.getByLabelText('E-mail'), dados.email);
  await user.type(screen.getByLabelText('Telefone'), dados.telefone);
  await user.type(screen.getByLabelText('Senha'), dados.senha);
}
beforeEach(() => vi.clearAllMocks());

describe('página /cadastro', () => {
  it('inicia marketing desmarcado e barra CPF inválido e senhas fora de 8..64 antes do envio', async () => {
    const user = userEvent.setup();
    render(<FormularioCadastro />);
    const marketing = screen.getByRole('checkbox', { name: /marketing/i }) as HTMLInputElement;
    expect(marketing.checked).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cadastroSchema.safeParse({ ...valido, senha: 'a'.repeat(65) }).success).toBe(false);

    await preencher(user, { ...valido, cpf: '12345678900', senha: '1234567' });
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Informe um CPF válido.')).toHaveAttribute('role', 'alert');
    expect(screen.getByText('A senha deve ter entre 8 e 64 caracteres.')).toHaveAttribute('role', 'alert');
    expect(mocks.requisitar).not.toHaveBeenCalled();
  });

  it('envia dados normalizados via lib/api.ts, grava sessão e redireciona', async () => {
    mocks.requisitar.mockResolvedValueOnce({ dados: sessaoValida, status: 201, correlationId: 'c1' });
    await expect(cadastrar(valido, '/cadastro')).rejects.toThrow('REDIRECT:/conta');
    expect(mocks.requisitar).toHaveBeenCalledWith(expect.objectContaining({
      metodo: 'post', caminho: '/auth/cadastro', cache: 'no-store',
      corpo: { nome: 'Ana Silva', cpf: '52998224725', email: 'ana@example.com', telefone: '11999998888', senha: valido.senha, consentimentoMarketing: false },
    }));
    expect(mocks.gravar).toHaveBeenCalledWith(expect.anything(), sessaoValida);
  });

  it('exibe erro RFC 9457 com role=alert sem vazar detalhes internos nem senha', async () => {
    const user = userEvent.setup();
    mocks.requisitar.mockRejectedValueOnce(new ApiError({ status: 500, codigo: 'ERRO_INTERNO', title: 'Internal', detail: 'SELECT * FROM usuarios senha-secreta', correlationId: 'c2' }));
    render(<FormularioCadastro />);
    await preencher(user);
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta).toHaveTextContent('Não foi possível concluir a operação. Tente novamente.');
    expect(alerta).not.toHaveTextContent('SELECT');
    expect(alerta).not.toHaveTextContent(valido.senha);

    mocks.requisitar.mockRejectedValueOnce(new ApiError({ status: 422, codigo: 'SENHA_VAZADA', title: 'Unprocessable', detail: 'Senha encontrada em vazamentos.', correlationId: 'c3' }));
    const erroVazada = await cadastrar(valido);
    expect(erroVazada.errors?.senha).toEqual(['Senha encontrada em vazamentos.']);
    expect(JSON.stringify(erroVazada)).not.toContain(valido.senha);
  });
});
