import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ jar: new Map<string, string>(), fetch: vi.fn(), notFound: vi.fn((): never => { throw new Error('NOT_FOUND'); }), redirect: vi.fn((u: string): never => { throw new Error(`REDIRECT:${u}`); }) }));
vi.mock('@/lib/env', () => ({ obterEnv: () => ({ API_BASE_URL: 'http://api.test/v1', BFF_PROXY_SHARED_SECRET: 'segredo', BFF_TRUST_INGRESS_CLIENT_IP: false }) }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (n: string) => (mocks.jar.has(n) ? { value: mocks.jar.get(n)! } : undefined) }), headers: async () => new Headers() }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/components/CabecalhoVitrine', () => ({ CabecalhoVitrine: () => <header data-testid="cabecalho" /> }));

import DetalhePedidoPage from '@/app/(cliente)/pedidos/[id]/page';
import { LinhaDoTempo } from '@/components/pedido/LinhaDoTempo';
import type { PedidoDetalheSaida } from '@/lib/pedidos';

const ID = '123e4567-e89b-42d3-a456-426614174010', U = (n: number) => `123e4567-e89b-42d3-a456-42661417400${n}`;
const cliente = { id: U(1), papel: 'CLIENTE', nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: null, telefone: null, emailVerificado: true, consentimentoMarketing: false, trocaSenhaObrigatoria: false, criadoEm: '2026-01-01T00:00:00Z' };
const base: PedidoDetalheSaida = {
  id: ID, numero: 100042, status: 'EM_SEPARACAO', formaPagamento: 'PIX', parcelas: 1, subtotalCentavos: 218900, descontoCupomCentavos: 10000, cupomCodigo: 'VOLT10', freteCentavos: 0, freteGratis: true, totalCentavos: 208900, pesoTotalGramas: 3200, regiaoFreteDigito: '0', prazoEntregaDiasUteis: 2,
  enderecoEntrega: { destinatario: 'Ana Souza', cep: '01310200', logradouro: 'Av. Paulista', numero: '1578', complemento: 'Apto 42', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP' },
  prazoPagamentoEm: '2026-11-25T13:10:00Z', pagoEm: '2026-11-25T12:42:00Z', enviadoEm: null, entregueEm: null, canceladoEm: null, motivoCancelamento: null, transportadora: null, codigoRastreio: null, criadoEm: '2026-11-25T12:40:00Z',
  itens: [{ id: U(2), produtoId: U(3), produtoNome: 'Monitor IPS 27 QHD', produtoMarca: 'VoltLab', quantidade: 1, precoUnitarioOriginalCentavos: 218900, precoUnitarioCentavos: 218900, promocaoId: null, descontoCupomCentavos: 10000, totalCentavos: 208900, pesoUnitarioGramas: 3200 }],
  historico: [{ id: U(5), statusAnterior: 'PAGO', statusNovo: 'EM_SEPARACAO', autorPapel: 'OPERADOR_LOGISTICO', observacao: 'Separação iniciada', criadoEm: '2026-11-25T14:15:00Z' }],
  pagamentos: [], estornos: [],
};
const resJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' } });
const montar = (p: PedidoDetalheSaida) => { mocks.jar.set('__Host-acesso', 'jwt-cli'); mocks.fetch.mockResolvedValueOnce(resJson(cliente)).mockResolvedValueOnce(resJson(p)); return DetalhePedidoPage({ params: Promise.resolve({ id: ID }) }); };

beforeEach(() => { vi.clearAllMocks(); mocks.jar.clear(); vi.stubGlobal('fetch', mocks.fetch); vi.stubEnv('NODE_ENV', 'production'); vi.stubEnv('APP_BASE_URL', 'https://loja.exemplo.test'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('LinhaDoTempo (M3-08)', () => {
  it('ordena cronologicamente em <ol> com rótulos, autores, <time> e trata lista vazia', () => {
    const { rerender } = render(<LinhaDoTempo historico={[
      { id: U(6), statusAnterior: 'EM_SEPARACAO', statusNovo: 'CANCELADO', autorPapel: 'ADMINISTRADOR', observacao: 'Cancelado pela gestão', criadoEm: '2026-11-25T16:00:00Z' },
      { id: U(4), statusAnterior: null, statusNovo: 'AGUARDANDO_PAGAMENTO', autorPapel: 'CLIENTE', observacao: 'Pedido criado', criadoEm: '2026-11-25T12:40:00Z' },
      { id: U(5), statusAnterior: 'AGUARDANDO_PAGAMENTO', statusNovo: 'PAGO', autorPapel: 'SISTEMA', observacao: 'PIX aprovado', criadoEm: '2026-11-25T12:42:00Z' },
      { id: U(7), statusAnterior: 'PAGO', statusNovo: 'EM_SEPARACAO', autorPapel: 'OPERADOR_LOGISTICO', observacao: 'Em estoque', criadoEm: '2026-11-25T14:00:00Z' },
    ]} />);
    const lista = screen.getByRole('list', { name: 'Linha do Tempo do Histórico do Pedido' }), itens = within(lista).getAllByRole('listitem');
    expect(lista.tagName).toBe('OL');
    expect(itens[0]).toHaveTextContent(/Aguardando Pagamento.*Pedido criado.*Autor: Cliente/);
    expect(itens[1]).toHaveTextContent(/Pago.*PIX aprovado.*Autor: Sistema/);
    expect(itens[2]).toHaveTextContent(/Em Separação.*Em estoque.*Autor: Operador Logístico/);
    expect(itens[3]).toHaveTextContent(/Cancelado.*Cancelado pela gestão.*Autor: Administrador/);
    expect(lista.querySelectorAll('time')).toHaveLength(4);
    expect(lista.querySelector('time')).toHaveAttribute('datetime', '2026-11-25T12:40:00Z');
    rerender(<LinhaDoTempo historico={[]} />);
    expect(screen.getByText(/Nenhum registro no histórico/)).toBeInTheDocument();
  });
});

describe('Tela /pedidos/[id] (M3-08)', () => {
  it('renderiza cabeçalho, itens, totais, endereço, links e omite rastreio/arrependimento em EM_SEPARACAO', async () => {
    render(await montar(base));
    expect(screen.getByRole('heading', { name: /Pedido #100042/ })).toBeInTheDocument();
    expect(screen.getByText('Monitor IPS 27 QHD')).toBeInTheDocument();
    expect(screen.getByText(/-R\$\s*100,00/)).toBeInTheDocument();
    expect(screen.getByText('Grátis')).toBeInTheDocument();
    expect(screen.getByText(/01310-200/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver comprovante' })).toHaveAttribute('href', `/pedidos/${ID}/comprovante`);
    expect(screen.getByRole('link', { name: 'Meus Pedidos' })).toHaveAttribute('href', '/pedidos');
    expect(screen.queryByRole('heading', { name: /Transporte e Código de Rastreio/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Política de arrependimento/ })).not.toBeInTheDocument();
  });
  it.each(['ENVIADO', 'ENTREGUE'] as const)('exibe rastreio e aviso de 7 dias em %s', async (status) => {
    render(await montar({ ...base, status, transportadora: 'JADLOG', codigoRastreio: 'JD984210554BR' }));
    expect(screen.getByText('Jadlog')).toBeInTheDocument();
    expect(screen.getByText('JD984210554BR')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Política de arrependimento \(7 dias\)/ })).toBeInTheDocument();
  });
  it('exibe Pagar agora em AGUARDANDO_PAGAMENTO e estornos em CANCELADO sem aviso de 7 dias', async () => {
    const { unmount } = render(await montar({ ...base, status: 'AGUARDANDO_PAGAMENTO', freteGratis: false, freteCentavos: 2500 }));
    expect(screen.getByRole('link', { name: 'Pagar agora' })).toHaveAttribute('href', `/checkout/${ID}/pagamento`);
    expect(screen.getByText(/R\$\s*25,00/)).toBeInTheDocument();
    unmount();
    render(await montar({ ...base, status: 'CANCELADO', motivoCancelamento: 'Desistência antes do envio', estornos: [
      { id: U(7), pagamentoId: U(8), valorCentavos: 208900, status: 'SOLICITADO', motivo: 'Cancelamento', concluidoEm: null, criadoEm: '2026-11-25T15:00:00Z' },
      { id: U(9), pagamentoId: U(8), valorCentavos: 5000, status: 'CONCLUIDO', motivo: 'Confirmado', concluidoEm: '2026-11-25T15:05:00Z', criadoEm: '2026-11-25T15:00:00Z' },
      { id: '123e4567-e89b-42d3-a456-426614174011', pagamentoId: U(8), valorCentavos: 1000, status: 'FALHOU', motivo: 'Erro gateway', concluidoEm: null, criadoEm: '2026-11-25T15:06:00Z' },
    ] }));
    const secao = screen.getByRole('heading', { name: 'Estorno do Pagamento' }).closest('section')!;
    expect(within(secao).getByText('Solicitado')).toBeInTheDocument();
    expect(within(secao).getByText('Concluído')).toBeInTheDocument();
    expect(within(secao).getByText('Falhou')).toBeInTheDocument();
    expect(screen.getByText(/Desistência antes do envio/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Política de arrependimento/ })).not.toBeInTheDocument();
  });
  it('exige CLIENTE com retorno para a própria URL e chama notFound em 404 ou id inválido', async () => {
    await expect(DetalhePedidoPage({ params: Promise.resolve({ id: ID }) })).rejects.toThrow(`REDIRECT:/login?retorno=%2Fpedidos%2F${ID}`);
    mocks.jar.set('__Host-acesso', 'jwt-op'); mocks.fetch.mockResolvedValueOnce(resJson({ ...cliente, papel: 'OPERADOR_LOGISTICO' }));
    await expect(DetalhePedidoPage({ params: Promise.resolve({ id: ID }) })).rejects.toThrow('REDIRECT:/acesso-negado');
    mocks.jar.set('__Host-acesso', 'jwt-cli'); mocks.fetch.mockResolvedValueOnce(resJson(cliente)).mockResolvedValueOnce(resJson({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Não encontrado', detail: 'Inexistente' }, 404));
    await expect(DetalhePedidoPage({ params: Promise.resolve({ id: ID }) })).rejects.toThrow('NOT_FOUND');
    mocks.fetch.mockResolvedValueOnce(resJson(cliente));
    await expect(DetalhePedidoPage({ params: Promise.resolve({ id: 'nao-uuid' }) })).rejects.toThrow('NOT_FOUND');
  });
});
