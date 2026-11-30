import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import CarregandoConta from '@/app/(cliente)/conta/loading';
import CarregandoEnderecos from '@/app/(cliente)/enderecos/loading';

describe('loading.tsx das rotas de (cliente)', () => {
  it('renderiza skeleton acessível e proporcional em /conta sem cores hexadecimais', () => {
    const { container } = render(<CarregandoConta />);
    const status = screen.getByRole('status', { name: 'Carregando minha conta' });
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Carregando dados da conta...')).toHaveClass('sr-only');
    expect(container.querySelector('main#conteudo')).toBeInTheDocument();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThanOrEqual(8);
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('renderiza skeleton acessível e proporcional em /enderecos sem cores hexadecimais', () => {
    const { container } = render(<CarregandoEnderecos />);
    const status = screen.getByRole('status', { name: 'Carregando Endereços de Entrega' });
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Carregando Endereços de Entrega...')).toHaveClass('sr-only');
    expect(container.querySelector('main#conteudo')).toBeInTheDocument();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThanOrEqual(8);
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
