import { describe, expect, it, jest } from '@jest/globals';
import type { DataSource } from 'typeorm';
import { PAPEIS } from '../../common/auth/acesso.js';
import { ConsultaPagamentosController } from './consulta-pagamentos.controller.js';
import { ConsultaPagamentosService } from './consulta-pagamentos.service.js';

const pedidoId = '019a0e10-1111-7000-8000-000000000001';
const pagId = '019a0e10-2222-7000-8000-000000000002';
const clienteId = 'cliente-1';
const agora = new Date('2026-01-02T03:04:05Z');
const linha = {
  id: pagId,
  pedidoId,
  forma: 'CARTAO_CREDITO',
  status: 'RECUSADO',
  valorCentavos: '1000',
  parcelas: 1,
  cartaoBandeira: 'VISA',
  cartaoUltimos4: '4242',
  pixCopiaECola: null,
  boletoLinhaDigitavel: null,
  expiraEm: null,
  motivoRecusa: 'Recusado',
  aprovadoEm: null,
  criadoEm: agora,
};

function fixture(pedidoExiste = true, linhas: unknown[] = [linha]) {
  const query = jest.fn<(sql: string, params?: unknown[]) => Promise<unknown[]>>().mockImplementation(async (sql) => {
    if (sql === 'SET TRANSACTION READ ONLY') return [];
    if (sql.includes('FROM pedidos')) return pedidoExiste ? [{ id: pedidoId }] : [];
    if (sql.includes('FROM pagamentos')) return linhas;
    return [];
  });
  const banco = {
    transaction: jest.fn(async (_n: string, fn: (m: unknown) => unknown) => fn({ query })),
  } as unknown as DataSource;
  return { query, service: new ConsultaPagamentosService(banco) };
}

const sqls = (q: ReturnType<typeof fixture>['query']) => q.mock.calls.map(([s]) => s);

describe('ConsultaPagamentosService', () => {
  it('lista as tentativas do Pedido do Cliente, mais recentes primeiro, no formato do contrato', async () => {
    const { service, query } = fixture();
    const r = await service.listar(clienteId, pedidoId);
    expect(r).toEqual({
      itens: [{ ...linha, valorCentavos: 1000, expiraEm: null, aprovadoEm: null, criadoEm: agora.toISOString() }],
    });
    const sql = sqls(query).find((s) => s.includes('FROM pagamentos')) ?? '';
    expect(sql).toContain('ORDER BY criado_em DESC');
    expect(query).toHaveBeenCalledWith(expect.stringContaining('FROM pedidos'), [pedidoId, clienteId]);
  });

  it('expõe do cartão só bandeira e 4 últimos dígitos', async () => {
    const { service } = fixture(true, [{ ...linha, numero: '4242424242424242', cvv: '123' }]);
    const [item] = (await service.listar(clienteId, pedidoId)).itens;
    expect(Object.keys(item ?? {}).sort()).toEqual(
      [
        'id', 'pedidoId', 'forma', 'status', 'valorCentavos', 'parcelas', 'cartaoBandeira', 'cartaoUltimos4',
        'pixCopiaECola', 'boletoLinhaDigitavel', 'expiraEm', 'motivoRecusa', 'aprovadoEm', 'criadoEm',
      ].sort(),
    );
  });

  it.each([
    ['Pedido inexistente ou de outro Cliente', () => fixture(false)],
    ['id de Pedido que não é UUID', () => fixture()],
  ])('lista: 404 RECURSO_NAO_ENCONTRADO para %s', async (nome, make) => {
    const { service, query } = make();
    const id = nome.includes('UUID') ? 'abc' : pedidoId;
    await expect(service.listar(clienteId, id)).rejects.toMatchObject({ status: 404 });
    await expect(service.listar(clienteId, id)).rejects.toMatchObject({ codigo: 'RECURSO_NAO_ENCONTRADO' });
    expect(sqls(query).some((s) => s.includes('FROM pagamentos'))).toBe(false);
  });

  it('detalhe: devolve o Pagamento do Pedido', async () => {
    const { service, query } = fixture();
    const r = await service.detalhar(clienteId, pedidoId, pagId);
    expect(r.id).toBe(pagId);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('pedido_id = $2'), [pagId, pedidoId]);
  });

  it('detalhe: 404 para Pagamento que não pertence ao Pedido', async () => {
    const { service } = fixture(true, []);
    await expect(service.detalhar(clienteId, pedidoId, pagId)).rejects.toMatchObject({ status: 404 });
  });

  it.each([
    ['Pedido alheio', fixture(false).service, pedidoId, pagId],
    ['pagamentoId não UUID', fixture().service, pedidoId, 'x'],
    ['pedidoId não UUID', fixture().service, 'x', pagId],
  ])('detalhe: 404 para %s', async (_n, service, p, g) => {
    await expect(service.detalhar(clienteId, p, g)).rejects.toMatchObject({ status: 404 });
  });
});

describe('ConsultaPagamentosController', () => {
  it('restringe ao papel CLIENTE e delega ao service', async () => {
    const { service } = fixture();
    const c = new ConsultaPagamentosController(service);
    expect(Reflect.getMetadata(PAPEIS, ConsultaPagamentosController.prototype.listar)).toEqual(['CLIENTE']);
    expect(Reflect.getMetadata(PAPEIS, ConsultaPagamentosController.prototype.detalhar)).toEqual(['CLIENTE']);
    const sessao = { usuarioId: clienteId } as never;
    await expect(c.listar(sessao, pedidoId)).resolves.toHaveProperty('itens');
    await expect(c.detalhar(sessao, pedidoId, pagId)).resolves.toHaveProperty('id', pagId);
  });
});
