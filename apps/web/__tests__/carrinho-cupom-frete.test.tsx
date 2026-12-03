import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import type { CarrinhoSaida } from '@/lib/schemas/carrinho';

const mocks = vi.hoisted(() => ({ obterCarrinho: vi.fn(), obterUsuarioOpcional: vi.fn() }));
vi.mock('@/lib/dal', () => ({ obterUsuarioOpcional: mocks.obterUsuarioOpcional }));
vi.mock('@/lib/carrinho', async (orig) => ({ ...(await orig<typeof import('@/lib/carrinho')>()), obterCarrinho: mocks.obterCarrinho }));

import PaginaCarrinho from '@/app/(loja)/carrinho/page';
import { ResumoCarrinho } from '@/components/carrinho/ResumoCarrinho';
import { criarCarrinhoVazio } from '@/lib/carrinho';

const ID = '123e4567-e89b-42d3-a456-426614174001';
const freteBase = { cep: '01310100', regiaoFreteDigito: '0', pesoTotalGramas: 600, valorCentavos: 2490, freteGratis: false, prazoEntregaDiasUteis: 2, faltaParaFreteGratisCentavos: 19901 };
const mkCarrinho = (p: Partial<CarrinhoSaida> = {}): CarrinhoSaida => ({
  ...criarCarrinhoVazio(), id: ID, subtotalCentavos: 20000, totalEstimadoCentavos: 20000,
  itens: [{ produtoId: ID, produtoNome: 'Teclado', produtoSlug: 'teclado', imagemPrincipalUrl: null, quantidade: 1, precoAnteriorCentavos: 20000, precoAtualCentavos: 20000, precoAlterado: false, subtotalCentavos: 20000, produtoDesativado: false, estoqueDisponivel: 5, estoqueInsuficiente: false }],
  ...p,
});

describe('Simulação de cupom e frete no carrinho (M2-07)', () => {
  beforeEach(() => {
    mocks.obterCarrinho.mockReset();
    mocks.obterUsuarioOpcional.mockReset();
    mocks.obterUsuarioOpcional.mockResolvedValue(null);
  });

  it('envia searchParams validados, exibe cupom aplicado, frete calculado e formulários GET sem JS', async () => {
    mocks.obterCarrinho.mockResolvedValueOnce(mkCarrinho({ cupomAplicado: 'VOLT10', descontoCupomCentavos: 2000, freteSimulado: freteBase, totalEstimadoCentavos: 20490 }));
    const { container } = render(await PaginaCarrinho({ searchParams: Promise.resolve({ cupomCodigo: ' volt10 ', cep: '01310-100' }) }));
    expect(mocks.obterCarrinho).toHaveBeenCalledWith({ retorno: '/carrinho', cupomCodigo: 'VOLT10', cep: '01310100' });
    expect(screen.getByRole('region', { name: 'Cupom de desconto' })).toHaveTextContent(/Cupom\s*VOLT10\s*aplicado/);
    expect(screen.getByRole('link', { name: 'Remover' })).toHaveAttribute('href', '/carrinho?cep=01310100');
    const secaoFrete = screen.getByRole('region', { name: 'Calcular Frete' });
    expect(secaoFrete).toHaveTextContent(/Região de Frete 0 · CEP\s*01310-100.*até 2 dias úteis.*600 g/);
    const forms = container.querySelectorAll('form[method="get"][action="/carrinho"]');
    expect(forms).toHaveLength(2);
    expect(forms[0]?.querySelector('input[type="hidden"][name="cep"]')).toHaveAttribute('value', '01310100');
    expect(forms[1]?.querySelector('input[type="hidden"][name="cupomCodigo"]')).toHaveAttribute('value', 'VOLT10');
    expect(screen.getByRole('complementary', { name: 'Resumo do Pedido' })).toHaveTextContent(/Desconto \(VOLT10\).*20,00.*Frete.*24,90.*Total estimado.*204,90/);
  });

  it('exibe motivo da recusa de cupom (422) e validação de CEP sem quebrar o carrinho', async () => {
    mocks.obterCarrinho.mockRejectedValueOnce(new ApiError({ status: 422, codigo: 'CUPOM_INVALIDO', title: 'Inválido', detail: 'Cupom expirado.', correlationId: 'cid' })).mockResolvedValueOnce(mkCarrinho({ freteSimulado: freteBase, totalEstimadoCentavos: 22490 }));
    render(await PaginaCarrinho({ searchParams: Promise.resolve({ cupomCodigo: 'EXPIRADO', cep: '01310100' }) }));
    expect(mocks.obterCarrinho).toHaveBeenNthCalledWith(2, { retorno: '/carrinho', cep: '01310100' });
    expect(screen.getByRole('alert')).toHaveTextContent('Cupom expirado.');
    expect(screen.getByLabelText('Código do Cupom')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('complementary', { name: 'Resumo do Pedido' })).toHaveTextContent(/224,90/);
    mocks.obterCarrinho.mockRejectedValueOnce(new ApiError({ status: 422, codigo: 'CUPOM_JA_UTILIZADO', title: 'Já usado', detail: 'Usado', correlationId: 'cid' })).mockResolvedValueOnce(mkCarrinho());
    render(await PaginaCarrinho({ searchParams: Promise.resolve({ cupomCodigo: 'UNICO15', cep: '123' }) }));
    expect(mocks.obterCarrinho).toHaveBeenLastCalledWith({ retorno: '/carrinho' });
    expect(screen.getByText('Você já utilizou este cupom em outro pedido.')).toBeInTheDocument();
    expect(screen.getByText(/Informe um CEP válido com 8 dígitos/)).toBeInTheDocument();
  });

  it('exibe "Calcule pelo CEP" sem simulação e garante que cupom nunca abate o frete', () => {
    const { rerender } = render(<ResumoCarrinho carrinho={mkCarrinho()} />);
    const resumo = screen.getByRole('complementary', { name: 'Resumo do Pedido' });
    expect(within(resumo).getByText('Calcule pelo CEP')).toBeInTheDocument();
    rerender(<ResumoCarrinho carrinho={mkCarrinho({ subtotalCentavos: 10000, descontoCupomCentavos: 10000, cupomAplicado: 'TUDO100', freteSimulado: freteBase, totalEstimadoCentavos: 2490 })} />);
    expect(resumo).toHaveTextContent(/100,00.*Desconto \(TUDO100\).*100,00.*Frete.*24,90.*Total estimado.*24,90/);
    expect(within(resumo).getByText(/nunca abate o Frete/i)).toBeInTheDocument();
  });
});