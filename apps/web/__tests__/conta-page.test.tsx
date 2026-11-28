import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ verificar: vi.fn(), sair: vi.fn() }));
vi.mock('@/lib/dal', () => ({ verificarSessao: mocks.verificar }));
vi.mock('@/lib/sair', () => ({ sair: mocks.sair }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => null }));
import Conta from '@/app/(cliente)/conta/page';
it('consulta a sessão e apresenta a conta com saída', async () => {
  mocks.verificar.mockResolvedValue({ nome: 'Ana', email: 'ana@example.com' });
  render(await Conta());
  expect(mocks.verificar).toHaveBeenCalledWith({ retorno: '/conta' });
  expect(screen.getByText('Ana')).toBeInTheDocument();
  expect(screen.getByText('ana@example.com')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sair' })).toBeInTheDocument();
});
