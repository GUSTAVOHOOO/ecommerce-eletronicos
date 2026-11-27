import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlternadorTema } from '@/components/AlternadorTema';
import { Button } from '@/components/ui/button';

function configurarMatchMedia(correspondeEscuro: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: correspondeEscuro,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('Componentes base de UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    delete document.documentElement.dataset.tema;
    configurarMatchMedia(false);
  });

  it('renderiza Button sobre Base UI com variantes e responde ao clique', async () => {
    const usuario = userEvent.setup();
    const aoClicar = vi.fn();

    render(
      <Button variant="default" onClick={aoClicar}>
        Adicionar ao Carrinho
      </Button>,
    );

    const botao = screen.getByRole('button', { name: 'Adicionar ao Carrinho' });
    expect(botao).toHaveAttribute('data-slot', 'button');

    await usuario.click(botao);
    expect(aoClicar).toHaveBeenCalledTimes(1);
  });

  it('alterna tema Claro/Escuro/Sistema no AlternadorTema persistindo em tema-loja', async () => {
    const usuario = userEvent.setup();
    render(<AlternadorTema />);

    const botaoClaro = screen.getByRole('button', { name: 'Claro' });
    const botaoEscuro = screen.getByRole('button', { name: 'Escuro' });
    const botaoSistema = screen.getByRole('button', { name: 'Sistema' });

    expect(botaoClaro).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    await usuario.click(botaoEscuro);
    expect(botaoEscuro).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('tema-loja')).toBe('dark');

    await usuario.click(botaoSistema);
    expect(botaoSistema).toHaveAttribute('aria-pressed', 'true');
    expect(window.localStorage.getItem('tema-loja')).toBe('system');
    expect(document.documentElement.dataset.tema).toBe('system');
  });
});
