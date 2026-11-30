import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TabelaParcelas, type OpcaoParcelamentoItem } from '@/components/TabelaParcelas';

describe('TabelaParcelas (RN-PAG-02, RN-PAG-10, RN-PRC-12)', () => {
  it('confia nas opcoesParcelamento da API mesmo com parcela abaixo de R$ 50,00', () => {
    const opcoes: OpcaoParcelamentoItem[] = [
      { parcelas: 1, valorParcelaCentavos: 4990, valorPrimeiraParcelaCentavos: 4990, totalCentavos: 4990 },
      { parcelas: 2, valorParcelaCentavos: 2495, valorPrimeiraParcelaCentavos: 2495, totalCentavos: 4990 },
      { parcelas: 3, valorParcelaCentavos: 1663, valorPrimeiraParcelaCentavos: 1664, totalCentavos: 4990 },
    ];
    render(<TabelaParcelas precoAtualCentavos={4990} opcoes={opcoes} />);

    const itens = screen.getAllByRole('listitem');
    expect(itens).toHaveLength(3);
    expect(screen.getByText(/ou até/i)).toHaveTextContent(/3x de R\$\s*16,63.*\(total R\$\s*49,90.*1ª parcela R\$\s*16,64\)/);
  });

  it('usa MIN_PARCELA = 5000 apenas como fallback quando a API não envia opções', () => {
    const { rerender } = render(<TabelaParcelas precoAtualCentavos={4990} />);
    expect(screen.queryByText(/sem juros/i)).not.toBeInTheDocument();

    rerender(<TabelaParcelas precoAtualCentavos={12000} opcoes={[]} />);
    const itens = screen.getAllByRole('listitem');
    expect(itens).toHaveLength(2);
    expect(itens[0]).toHaveTextContent(/1x de R\$\s*120,00/);
    expect(itens[1]).toHaveTextContent(/2x de R\$\s*60,00/);
  });

  it('omite o bloco recolhível "Ver tabela de parcelas" quando só existe a opção 1x', () => {
    const { rerender } = render(<TabelaParcelas precoAtualCentavos={7500} />);
    expect(screen.getByText(/sem juros no cartão/i)).toHaveTextContent(/^em 1x de R\$\s*75,00 sem juros no cartão \(total R\$\s*75,00\)$/);
    expect(screen.queryByText(/Ver tabela de parcelas/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();

    rerender(
      <TabelaParcelas
        precoAtualCentavos={7500}
        opcoes={[{ parcelas: 1, valorParcelaCentavos: 7500, valorPrimeiraParcelaCentavos: 7500, totalCentavos: 7500 }]}
      />,
    );
    expect(screen.queryByText(/Ver tabela de parcelas/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('exibe o total em cada linha e sinaliza a 1ª parcela apenas quando diferir da parcela padrão', () => {
    const opcoes: OpcaoParcelamentoItem[] = [
      { parcelas: 1, valorParcelaCentavos: 10001, valorPrimeiraParcelaCentavos: 10001, totalCentavos: 10001 },
      { parcelas: 2, valorParcelaCentavos: 5000, valorPrimeiraParcelaCentavos: 5001, totalCentavos: 10001 },
    ];
    const { rerender } = render(<TabelaParcelas precoAtualCentavos={10001} opcoes={opcoes} />);

    expect(screen.getByText(/sem juros no cartão/i)).toHaveTextContent(
      /ou até 2x de R\$\s*50,00 sem juros no cartão \(total R\$\s*100,01 · 1ª parcela R\$\s*50,01\)/,
    );

    const lista = screen.getByRole('list');
    const itens = within(lista).getAllByRole('listitem');
    expect(itens).toHaveLength(2);

    expect(itens[0]).toHaveTextContent(/1x de R\$\s*100,01 sem juros \(total R\$\s*100,01\)/);
    expect(itens[0]?.textContent).not.toMatch(/1ª parcela/i);

    expect(itens[1]).toHaveTextContent(/2x de R\$\s*50,00 sem juros \(total R\$\s*100,01 · 1ª parcela R\$\s*50,01\)/);

    rerender(
      <TabelaParcelas
        precoAtualCentavos={10000}
        opcoes={[
          { parcelas: 1, valorParcelaCentavos: 10000, valorPrimeiraParcelaCentavos: 10000, totalCentavos: 10000 },
          { parcelas: 2, valorParcelaCentavos: 5000, valorPrimeiraParcelaCentavos: 5000, totalCentavos: 10000 },
        ]}
      />,
    );
    expect(screen.getByText(/sem juros no cartão/i)).toHaveTextContent(
      /^ou até 2x de R\$\s*50,00 sem juros no cartão \(total R\$\s*100,00\)$/,
    );
  });
});
