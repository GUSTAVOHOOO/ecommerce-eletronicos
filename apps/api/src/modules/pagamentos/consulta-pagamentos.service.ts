import { Inject, Injectable } from '@nestjs/common';
import type { components } from '@loja/contrato';
import { DataSource, type EntityManager } from 'typeorm';
import { ProblemaException } from '../../common/errors/problema.exception.js';
import { COLUNAS_PAGAMENTO, mapearPagamentoSaida, type PagamentoLinha } from './pagamento-saida.js';

type PagamentoSaida = components['schemas']['PagamentoSaida'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function naoEncontrado(detail: string): never {
  throw new ProblemaException({ status: 404, codigo: 'RECURSO_NAO_ENCONTRADO', title: 'Recurso não encontrado', detail });
}

@Injectable()
export class ConsultaPagamentosService {
  constructor(@Inject(DataSource) private readonly banco: DataSource) {}

  async listar(clienteId: string, pedidoId: string): Promise<components['schemas']['ListaPagamentosSaida']> {
    return this.lerPedido(clienteId, pedidoId, async (m) => {
      const linhas = (await m.query(
        `SELECT ${COLUNAS_PAGAMENTO} FROM pagamentos WHERE pedido_id = $1 ORDER BY criado_em DESC, id DESC`,
        [pedidoId],
      )) as PagamentoLinha[];
      return { itens: linhas.map(mapearPagamentoSaida) };
    });
  }

  async detalhar(clienteId: string, pedidoId: string, pagamentoId: string): Promise<PagamentoSaida> {
    if (!UUID.test(pagamentoId)) return naoEncontrado('Pagamento não encontrado.');
    return this.lerPedido(clienteId, pedidoId, async (m) => {
      const [linha] = (await m.query(
        `SELECT ${COLUNAS_PAGAMENTO} FROM pagamentos WHERE id = $1 AND pedido_id = $2`,
        [pagamentoId, pedidoId],
      )) as PagamentoLinha[];
      return linha ? mapearPagamentoSaida(linha) : naoEncontrado('Pagamento não encontrado.');
    });
  }

  /** Leitura em transação somente leitura, após confirmar que o Pedido é do Cliente (404 sem revelar existência). */
  private async lerPedido<T>(clienteId: string, pedidoId: string, ler: (m: EntityManager) => Promise<T>): Promise<T> {
    if (!UUID.test(pedidoId)) return naoEncontrado('Pedido não encontrado.');
    return this.banco.transaction('REPEATABLE READ', async (m) => {
      await m.query('SET TRANSACTION READ ONLY');
      const [pedido] = (await m.query('SELECT id FROM pedidos WHERE id = $1 AND cliente_id = $2', [
        pedidoId,
        clienteId,
      ])) as unknown[];
      return pedido ? ler(m) : naoEncontrado('Pedido não encontrado.');
    });
  }
}
