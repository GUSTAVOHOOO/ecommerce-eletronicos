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

  it('consulta a sessão e apresenta moldura, Meus dados e Segurança com identificação protegida', async () => {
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
    expect(screen.getAllByText('ana@example.com').length).toBeGreaterThanOrEqual(1);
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
    expect(within(menu).getByRole('link', { name: 'Meus pedidos' })).toHaveAttribute('href', '/pedidos');
    expect(within(menu).getByRole('link', { name: 'Lista de desejos' })).toHaveAttribute('href', '/lista-desejos');
    expect(within(menu).getByRole('link', { name: 'Minhas avaliações' })).toHaveAttribute('href', '/avaliacoes');
    expect(within(menu).getByRole('link', { name: 'Privacidade' })).toHaveAttribute('href', '/conta#privacidade');
    expect(screen.queryByRole('link', { name: /Ir para o Painel|Ir para a Operação/ })).not.toBeInTheDocument();

    const secaoDados = screen.getByRole('region', { name: 'Meus dados' });
    expect(secaoDados).toHaveAttribute('id', 'meus-dados');
    expect(within(secaoDados).getByRole('heading', { level: 3, name: 'Identificação protegida' })).toBeInTheDocument();
    expect(within(secaoDados).getByText('Somente leitura')).toBeInTheDocument();
    expect(within(secaoDados).getByText('ana@example.com')).toBeInTheDocument();
    expect(within(secaoDados).getByText('•••.456.789-••')).toBeInTheDocument();

    const secaoSeguranca = screen.getByRole('region', { name: 'Segurança' });
    expect(secaoSeguranca).toHaveAttribute('id', 'seguranca');
    expect(within(secaoSeguranca).getByText('Use de 8 a 64 caracteres.')).toBeInTheDocument();
    expect(within(secaoSeguranca).getByRole('link', { name: 'Esqueci minha senha' })).toHaveAttribute('href', '/recuperar-senha');
    expect(within(secaoSeguranca).getByRole('heading', { level: 3, name: 'Sessão neste navegador' })).toBeInTheDocument();
    expect(within(secaoSeguranca).getByRole('button', { name: 'Sair da conta' })).toBeInTheDocument();

    const secaoPrivacidade = screen.getByRole('region', { name: 'Privacidade e LGPD' });
    expect(secaoPrivacidade).toHaveAttribute('id', 'privacidade');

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

  it('adapta política de senha para conta interna (12 a 64), omite endereços e oculta CPF ausente', async () => {
    mocks.verificar.mockResolvedValue({
      nome: 'Admin',
      email: 'admin@example.com',
      papel: 'ADMINISTRADOR',
      emailVerificado: true,
    });
    render(await Conta());
    expect(screen.getByText('Conta Administrador')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para o Painel' })).toHaveAttribute('href', '/admin');
    expect(screen.getByText('Use de 12 a 64 caracteres.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Endereços/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Meus pedidos|Lista de desejos|Minhas avaliações|Privacidade/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Privacidade e LGPD' })).not.toBeInTheDocument();

    const secaoDados = screen.getByRole('region', { name: 'Meus dados' });
    expect(within(secaoDados).getByText('admin@example.com')).toBeInTheDocument();
    expect(within(secaoDados).queryByText('CPF cadastrado')).not.toBeInTheDocument();
  });

  it('exibe atalho Ir para a Operação no topo de /conta para Operador Logístico', async () => {
    mocks.verificar.mockResolvedValue({
      nome: 'Carlos',
      email: 'operador@example.com',
      papel: 'OPERADOR_LOGISTICO',
      emailVerificado: true,
    });
    render(await Conta());
    expect(screen.getByText('Conta Operador Logístico')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para a Operação' })).toHaveAttribute('href', '/operacao/pedidos');
  });
});
