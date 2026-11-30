import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verificar: vi.fn(), sair: vi.fn() }));
vi.mock('@/lib/dal', () => ({ verificarSessao: mocks.verificar }));
vi.mock('@/lib/sair', () => ({ sair: mocks.sair }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => null }));
import Conta from '@/app/(cliente)/conta/page';

describe('página /conta', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('consulta a sessão e apresenta conta de cliente verificado com link para /enderecos', async () => {
    mocks.verificar.mockResolvedValue({
      nome: 'Ana',
      email: 'ana@example.com',
      papel: 'CLIENTE',
      emailVerificado: true,
    });
    render(await Conta());
    expect(mocks.verificar).toHaveBeenCalledWith({ retorno: '/conta' });
    expect(screen.getByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Endereços de Entrega/i })).toHaveAttribute(
      'href',
      '/enderecos',
    );
    expect(screen.getByText('Use de 8 a 64 caracteres.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });

  it('exibe aviso com link para /verificar-email quando e-mail não está verificado', async () => {
    mocks.verificar.mockResolvedValue({
      nome: 'Ana',
      email: 'ana@example.com',
      papel: 'CLIENTE',
      emailVerificado: false,
    });
    render(await Conta());
    const aviso = screen.getByRole('status');
    expect(aviso).toHaveTextContent(/Confirme seu e-mail/i);
    expect(screen.getByRole('link', { name: /Verificar e-mail/i })).toHaveAttribute(
      'href',
      '/verificar-email',
    );
  });

  it('adapta política de senha para conta interna (12 a 64) e omite link de endereços', async () => {
    mocks.verificar.mockResolvedValue({
      nome: 'Admin',
      email: 'admin@example.com',
      papel: 'ADMINISTRADOR',
      emailVerificado: true,
    });
    render(await Conta());
    expect(screen.getByText('Use de 12 a 64 caracteres.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Endereços de Entrega/i })).not.toBeInTheDocument();
  });
});
