import { render, screen, within } from '@testing-library/react';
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

  it('consulta a sessão e apresenta moldura de cliente verificado com menu da conta', async () => {
    mocks.verificar.mockResolvedValue({
      nome: 'Ana Oliveira',
      email: 'ana@example.com',
      papel: 'CLIENTE',
      emailVerificado: true,
      cpf: '12345678901',
    });
    render(await Conta());
    expect(mocks.verificar).toHaveBeenCalledWith({ retorno: '/conta' });
    expect(screen.getByRole('heading', { level: 1, name: 'Olá, Ana Oliveira' })).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    expect(screen.getByText('E-mail verificado')).toBeInTheDocument();
    expect(screen.getByText('Conta Cliente')).toBeInTheDocument();
    expect(screen.getByText('CPF •••.456.789-••')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    const trilha = screen.getByRole('navigation', { name: 'Trilha de navegação' });
    expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/');

    const menu = screen.getByRole('navigation', { name: 'Menu da conta' });
    expect(within(menu).getByRole('link', { name: 'Meus dados' })).toHaveAttribute('href', '/conta#meus-dados');
    expect(within(menu).getByRole('link', { name: 'Segurança' })).toHaveAttribute('href', '/conta#seguranca');
    expect(within(menu).getByRole('link', { name: /^Endereços$/i })).toHaveAttribute('href', '/enderecos');
    expect(within(menu).queryByRole('link', { name: /Pedidos|Desejos|Privacidade/i })).not.toBeInTheDocument();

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
    expect(screen.getByText('E-mail não verificado')).toBeInTheDocument();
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
    expect(screen.getByText('Conta Administrador')).toBeInTheDocument();
    expect(screen.getByText('Use de 12 a 64 caracteres.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Endereços/i })).not.toBeInTheDocument();
  });
});
